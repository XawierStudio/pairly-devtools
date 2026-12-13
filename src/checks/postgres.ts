import pg from 'pg';
import { clean, round, safeError, safeUrl, withTimeout } from '../safe.js';
import { fail, ok, warn, type CheckResult, type Finding } from '../types.js';

export interface PostgresStats {
  connections: number;
  maxConnections: number;
  /** null until the database has read any block. */
  cacheHitRatio: number | null;
  idleInTransaction: number;
  longRunning: number;
  /** False when the role cannot see other sessions' state. */
  seesAllSessions: boolean;
}

export function evaluatePostgres(stats: PostgresStats): Finding[] {
  const findings: Finding[] = [];
  const percent = Math.round((stats.connections / stats.maxConnections) * 100);
  const level = percent >= 95 ? fail : percent >= 80 ? warn : ok;
  findings.push(level(`Connections at ${percent}% of non-reserved connections`));

  if (stats.cacheHitRatio !== null && stats.cacheHitRatio < 0.9) {
    findings.push(warn(`Buffer cache hit ratio is ${round(stats.cacheHitRatio * 100)}%`));
  }
  if (!stats.seesAllSessions) {
    findings.push(
      warn('Role lacks pg_read_all_stats: long and idle transactions of other roles are hidden'),
    );
  }
  if (stats.idleInTransaction > 0) {
    findings.push(warn(`${stats.idleInTransaction} sessions idle in transaction for over 60 s`));
  }
  if (stats.longRunning > 0) {
    findings.push(warn(`${stats.longRunning} queries running for over 60 s`));
  }
  return findings;
}

const STATS_QUERY = `
  SELECT
    current_setting('server_version') AS version,
    current_setting('max_connections')::int
      - current_setting('superuser_reserved_connections')::int
      - COALESCE(current_setting('reserved_connections', true)::int, 0) AS max_connections,
    pg_database_size(current_database())::float8 AS size_bytes,
    pg_has_role(current_user, 'pg_read_all_stats', 'USAGE') AS sees_all,
    (SELECT blks_hit::float8 / NULLIF(blks_hit + blks_read, 0)
       FROM pg_stat_database WHERE datname = current_database()) AS cache_hit_ratio,
    (SELECT count(*)::int FROM pg_stat_activity
      WHERE backend_type = 'client backend'
         OR (backend_type IS NULL AND datid IS NOT NULL AND usesysid IS NOT NULL)) AS connections,
    (SELECT count(*)::int FROM pg_stat_activity
      WHERE state LIKE 'idle in transaction%'
        AND state_change < now() - interval '60 seconds') AS idle_in_transaction,
    (SELECT count(*)::int FROM pg_stat_activity
      WHERE state = 'active' AND backend_type = 'client backend'
        AND query_start < now() - interval '60 seconds') AS long_running
`;

/** Reads statistics views inside a READ ONLY transaction with a statement timeout. */
export async function checkPostgres(url: string, timeoutMs: number): Promise<CheckResult> {
  const result: CheckResult = {
    check: 'postgres',
    target: safeUrl(url),
    metrics: {},
    findings: [],
  };
  let client: pg.Client | undefined;
  try {
    client = new pg.Client({
      connectionString: url,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      application_name: 'pairly-devtools',
    });
    client.on('error', () => {});
    await withTimeout(client.connect(), timeoutMs);
    // Transaction-local settings, so a connection pooler never inherits them.
    await client.query('BEGIN READ ONLY');
    await client.query("SELECT set_config('statement_timeout', $1, true)", [String(timeoutMs)]);
    const started = performance.now();
    const row = (await client.query(STATS_QUERY)).rows[0];
    const queryMs = performance.now() - started;
    await client.query('COMMIT');

    result.metrics = {
      version: clean(row.version),
      statsQueryMs: round(queryMs, 2),
      connections: `${row.connections}/${row.max_connections}`,
      databaseSizeMb: round(row.size_bytes / 1024 / 1024),
      cacheHitRatio: row.cache_hit_ratio === null ? 'n/a' : round(row.cache_hit_ratio * 100),
    };
    result.findings = evaluatePostgres({
      connections: row.connections,
      maxConnections: row.max_connections,
      cacheHitRatio: row.cache_hit_ratio,
      idleInTransaction: row.idle_in_transaction,
      longRunning: row.long_running,
      seesAllSessions: row.sees_all,
    });
  } catch (error) {
    result.findings = [fail(`PostgreSQL check failed: ${safeError(error, url)}`)];
  } finally {
    // end() can hang on a half-open socket; do not let it outlive the check.
    if (client) {
      // Giving up on end() is not enough: the open socket would keep the process alive.
      const { connection } = client as unknown as { connection: { stream: { destroy(): void } } };
      await withTimeout(client.end(), 1000).catch(() => connection.stream.destroy());
    }
  }
  return result;
}
