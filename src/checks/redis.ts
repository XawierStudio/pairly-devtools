import { createClient } from 'redis';
import { clean, round, safeError, safeUrl, withTimeout } from '../safe.js';
import { fail, ok, warn, type CheckResult, type Finding } from '../types.js';

export function parseInfo(info: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of info.split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0 && !line.startsWith('#')) {
      fields[line.slice(0, colon)] = line.slice(colon + 1).trim();
    }
  }
  return fields;
}

export function evaluateRedis(info: Record<string, string>): Finding[] {
  const findings: Finding[] = [];
  const number = (key: string) => Number(info[key] ?? 0);

  const max = number('maxmemory');
  if (max === 0) findings.push(warn('maxmemory is not set'));
  else {
    const percent = Math.round((number('used_memory') / max) * 100);
    findings.push((percent >= 90 ? warn : ok)(`Memory usage ${percent}% of maxmemory`));
  }
  if (number('rejected_connections') > 0) {
    findings.push(warn(`${number('rejected_connections')} connections rejected since start`));
  }
  if (number('evicted_keys') > 0) {
    findings.push(warn(`${number('evicted_keys')} keys evicted since start`));
  }
  if (info.rdb_last_bgsave_status && info.rdb_last_bgsave_status !== 'ok') {
    findings.push(fail('Last RDB snapshot failed'));
  }
  if (info.aof_last_write_status && info.aof_last_write_status !== 'ok') {
    findings.push(fail('Last AOF write failed'));
  }
  if (info.master_link_status === 'down') findings.push(fail('Replication link to master is down'));
  return findings;
}

/** Sends PING and INFO, plus the client library handshake (AUTH, CLIENT SETINFO, SELECT). */
export async function checkRedis(url: string, timeoutMs: number): Promise<CheckResult> {
  const result: CheckResult = { check: 'redis', target: safeUrl(url), metrics: {}, findings: [] };
  let client: ReturnType<typeof createClient> | undefined;
  try {
    client = createClient({
      url,
      // RESP2 also works with Redis 5 and RESP2-only proxies.
      RESP: 2,
      maintNotifications: 'disabled',
      socket: { connectTimeout: timeoutMs, reconnectStrategy: false },
    });
    // Without a listener node-redis turns socket errors into a crash; they also
    // reject the pending command, which is where they are reported.
    client.on('error', () => {});
    await withTimeout(client.connect(), timeoutMs);

    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      const started = performance.now();
      await withTimeout(client.ping(), timeoutMs);
      samples.push(performance.now() - started);
    }
    samples.sort((a, b) => a - b);
    const info = parseInfo(await withTimeout(client.info(), timeoutMs));

    result.metrics = {
      version: clean(info.redis_version ?? 'unknown'),
      pingMedianMs: round(samples[2]!, 2),
      usedMemory: clean(info.used_memory_human ?? 'unknown'),
      connectedClients: Number(info.connected_clients ?? 0),
      uptimeDays: Number(info.uptime_in_days ?? 0),
    };
    result.findings = evaluateRedis(info);
  } catch (error) {
    result.findings = [fail(`Redis check failed: ${safeError(error, url)}`)];
  } finally {
    if (client?.isOpen) client.destroy();
  }
  return result;
}
