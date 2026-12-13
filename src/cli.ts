#!/usr/bin/env node
import { constants, realpathSync } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { checkHttp } from './checks/http.js';
import { checkNode } from './checks/node.js';
import { checkPostgres } from './checks/postgres.js';
import { checkRedis } from './checks/redis.js';
import { render, summarize, type Format } from './report.js';
import type { CheckResult } from './types.js';

const HELP = `pairly-devtools: read-only health diagnostics

Usage: pairly-devtools <command> [options]

Commands:
  node              Inspect the Node.js runtime this command runs in
  http <url...>     Probe HTTP(S) endpoints (status, timings, TLS, headers)
  redis             PING and INFO against the server in $REDIS_URL
  postgres          Statistics views of the database in $DATABASE_URL
  all [url...]      node, the given URLs, and redis/postgres when configured

Options:
  -f, --format <text|json|markdown>   Output format (default: text)
  -o, --output <file>                 Write the report to a file (mode 0600, no symlinks)
  -t, --timeout <ms>                  Per-operation timeout (default: 5000)
      --max-ttfb <ms>                 Slow response threshold (default: 1000)
      --redis-env <name>              Variable holding the Redis URL
      --postgres-env <name>           Variable holding the PostgreSQL URL
      --strict                        Exit 1 on warnings too
  -h, --help                          Show this help
  -v, --version                       Show the version

Connection strings are read from environment variables only, so that passwords
never appear in the process list or shell history.

Exit status: 0 healthy, 1 a check failed, 2 usage or output error.
`;

const COMMANDS = ['node', 'http', 'redis', 'postgres', 'all'];

// Messages never include what the user typed: it may be a connection string.
class UsageError extends Error {}

export interface Io {
  env: Record<string, string | undefined>;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  color: boolean;
}

export async function run(argv: string[], io: Io): Promise<number> {
  try {
    const { values, positionals } = parse(argv);
    if (values.version) {
      io.stdout('0.1.0\n');
      return 0;
    }
    const [command, ...urls] = positionals;
    if (values.help || !command) {
      io.stdout(HELP);
      return values.help ? 0 : 2;
    }

    if (!COMMANDS.includes(command)) throw new UsageError('unknown command');
    for (const option of ['redis-env', 'postgres-env'] as const) {
      const name = values[option];
      if (name === undefined) continue;
      if (!/^[A-Za-z_]\w*$/.test(name)) {
        throw new UsageError(`--${option} takes a variable name, not a URL`);
      }
      // A named variable that is missing must not be skipped silently by 'all'.
      if (!io.env[name]) throw new UsageError(`the variable given to --${option} is not set`);
    }
    const format = values.format as Format;
    if (!['text', 'json', 'markdown'].includes(format)) throw new UsageError('unknown --format');
    const timeoutMs = positive(values.timeout, '--timeout');
    const maxTtfbMs = positive(values['max-ttfb'], '--max-ttfb');
    const redisUrl = io.env[values['redis-env'] ?? 'REDIS_URL'];
    const postgresUrl = io.env[values['postgres-env'] ?? 'DATABASE_URL'];
    if (urls.length > 20) throw new UsageError('at most 20 URLs per run');
    if (urls.length && command !== 'http' && command !== 'all') {
      throw new UsageError('this command takes no arguments; set URLs in environment variables');
    }

    for (const url of urls) {
      const parsed = URL.canParse(url) ? new URL(url) : undefined;
      if (parsed?.username || parsed?.password) {
        throw new UsageError('URLs with credentials are not accepted');
      }
    }

    const http = () => urls.map((url) => checkHttp(url, { timeoutMs, maxTtfbMs }));
    let pending: (CheckResult | Promise<CheckResult>)[];
    switch (command) {
      case 'node':
        pending = [checkNode(io.env)];
        break;
      case 'http':
        if (!urls.length) throw new UsageError('http needs at least one URL');
        pending = http();
        break;
      case 'redis':
        if (!redisUrl) throw new UsageError('the Redis URL variable is not set');
        pending = [checkRedis(redisUrl, timeoutMs)];
        break;
      case 'postgres':
        if (!postgresUrl) throw new UsageError('the PostgreSQL URL variable is not set');
        pending = [checkPostgres(postgresUrl, timeoutMs)];
        break;
      case 'all':
        pending = [checkNode(io.env), ...http()];
        if (redisUrl) pending.push(checkRedis(redisUrl, timeoutMs));
        if (postgresUrl) pending.push(checkPostgres(postgresUrl, timeoutMs));
        break;
      default:
        throw new UsageError('unknown command');
    }
    const results = await Promise.all(pending);

    let outputFailed = false;
    if (values.output !== undefined) {
      try {
        await writeReport(values.output, render(results, format));
        io.stderr('Report written\n');
      } catch (error) {
        const { code = 'unknown error' } = error as NodeJS.ErrnoException;
        io.stderr(`pairly-devtools: could not write the report (${code})\n`);
        // Do not lose the results.
        io.stdout(render(results, format));
        outputFailed = true;
      }
    } else {
      io.stdout(render(results, format, io.color));
    }
    const summary = summarize(results);
    if (outputFailed) return 2;
    return summary.fail > 0 || (values.strict && summary.warn > 0) ? 1 : 0;
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.stderr(`pairly-devtools: ${error.message}\nRun pairly-devtools --help for usage.\n`);
    return 2;
  }
}

/** Refuses to follow a symlink, so a planted link cannot redirect the write. */
async function writeReport(path: string, content: string): Promise<void> {
  const { O_WRONLY, O_CREAT, O_NOFOLLOW = 0 } = constants;
  // Windows has no O_NOFOLLOW.
  if ((await lstat(path).catch(() => undefined))?.isSymbolicLink()) {
    throw Object.assign(new Error('symlink'), { code: 'ELOOP' });
  }
  const file = await open(path, O_WRONLY | O_CREAT | O_NOFOLLOW, 0o600);
  try {
    // Never chmod a device such as /dev/null.
    // Truncate only after chmod succeeded, so a refusal leaves the old report intact.
    if ((await file.stat()).isFile()) {
      await file.chmod(0o600);
      await file.truncate();
    }
    await file.writeFile(content);
  } finally {
    await file.close();
  }
}

function parse(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: 'string', short: 'f', default: 'text' },
        output: { type: 'string', short: 'o' },
        timeout: { type: 'string', short: 't', default: '5000' },
        'max-ttfb': { type: 'string', default: '1000' },
        'redis-env': { type: 'string' },
        'postgres-env': { type: 'string' },
        strict: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch {
    // parseArgs echoes the offending argument, which may be a secret.
    throw new UsageError('invalid option');
  }
}

function positive(value: string, name: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 60_000) {
    throw new UsageError(`${name} must be an integer between 1 and 60000`);
  }
  return n;
}

// npm installs the bin as a symlink, so compare real paths.
const entry = process.argv[1];
// resolve() adds the extension that `node dist/src/cli` leaves out.
if (
  entry &&
  realpathSync(createRequire(import.meta.url).resolve(entry)) === fileURLToPath(import.meta.url)
) {
  const env = { ...process.env };
  // Certificates are always verified; the node check still reports the setting from the copy.
  delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  process.exitCode = await run(process.argv.slice(2), {
    env,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    color: process.stdout.isTTY === true && !process.env.NO_COLOR,
  });
}
