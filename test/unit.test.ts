import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateHttp, type HttpProbe } from '../src/checks/http.js';
import { evaluateNode, type NodeSnapshot } from '../src/checks/node.js';
import { evaluatePostgres, type PostgresStats } from '../src/checks/postgres.js';
import { evaluateRedis, parseInfo } from '../src/checks/redis.js';
import { render } from '../src/report.js';
import { clean, safeError, safeUrl, withTimeout } from '../src/safe.js';
import type { Finding } from '../src/types.js';

const levels = (findings: Finding[]) => findings.map((f) => f.level);
const worst = (findings: Finding[]) =>
  levels(findings).includes('fail') ? 'fail' : levels(findings).includes('warn') ? 'warn' : 'ok';

const node: NodeSnapshot = {
  version: 'v24.0.0',
  now: new Date('2026-12-01'),
  heapLimitMb: 2048,
  constrainedMb: undefined,
  env: {},
};

test('node: a supported LTS line without risky settings is ok', () => {
  assert.equal(worst(evaluateNode(node)), 'ok');
});

test('node: end of life, approaching end of life and odd releases', () => {
  const at = (version: string, now: string) =>
    worst(evaluateNode({ ...node, version, now: new Date(now) }));
  assert.equal(at('v22.1.0', '2027-05-01'), 'fail');
  assert.equal(at('v22.1.0', '2027-01-01'), 'warn');
  assert.equal(at('v25.0.0', '2026-12-01'), 'fail');
  assert.equal(at('v16.0.0', '2026-12-01'), 'fail');
  assert.equal(at('v99.0.0', '2026-12-01'), 'warn');
});

test('node: disabled TLS verification fails, inspector and heap limit warn', () => {
  assert.equal(
    worst(evaluateNode({ ...node, env: { NODE_TLS_REJECT_UNAUTHORIZED: '0' } })),
    'fail',
  );
  assert.equal(worst(evaluateNode({ ...node, env: { NODE_OPTIONS: '--inspect=0' } })), 'warn');
  assert.equal(worst(evaluateNode({ ...node, constrainedMb: 512 })), 'warn');
});

const http: HttpProbe = {
  url: new URL('https://a.example/start'),
  status: 200,
  headers: { 'strict-transport-security': 'max-age=1', 'x-content-type-options': 'nosniff' },
  ttfbMs: 20,
  certDaysLeft: 90,
};

test('http: healthy response, failures and warnings', () => {
  assert.equal(worst(evaluateHttp(http, 1000)), 'ok');
  assert.equal(worst(evaluateHttp({ ...http, status: 503 }, 1000)), 'fail');
  assert.equal(worst(evaluateHttp({ ...http, ttfbMs: 1500 }, 1000)), 'warn');
  assert.equal(worst(evaluateHttp({ ...http, certDaysLeft: 3 }, 1000)), 'warn');
  assert.equal(worst(evaluateHttp({ ...http, headers: {} }, 1000)), 'warn');
});

test('http: a redirect target is reported without its query string', () => {
  for (const location of [
    'https://a.example/x?token=secret',
    '/x?token=secret',
    '//user:secret@b.example/x',
  ]) {
    const [finding] = evaluateHttp({ ...http, status: 302, headers: { location } }, 1000);
    assert.match(finding!.message, /redirect to .*\/x/);
    assert.doesNotMatch(finding!.message, /secret/);
  }
});

test('http: an expired certificate is a failure', () => {
  assert.equal(worst(evaluateHttp({ ...http, certDaysLeft: -5 }, 1000)), 'fail');
});

test('safe: a password with a malformed escape is still redacted', () => {
  const message = safeError(new Error('auth failed for 50%off'), 'redis://:50%off@127.0.0.1:1');
  assert.doesNotMatch(message, /50%off/);
});

test('redis: parses INFO and flags failed persistence', () => {
  const info = parseInfo('# Server\r\nredis_version:7.4.0\r\nmaxmemory:100\r\nused_memory:95\r\n');
  assert.equal(info.redis_version, '7.4.0');
  assert.equal(worst(evaluateRedis(info)), 'warn');
  assert.equal(worst(evaluateRedis({ ...info, rdb_last_bgsave_status: 'err' })), 'fail');
});

test('postgres: connection pressure and hidden sessions', () => {
  const stats: PostgresStats = {
    connections: 5,
    maxConnections: 100,
    cacheHitRatio: 0.99,
    idleInTransaction: 0,
    longRunning: 0,
    seesAllSessions: true,
  };
  assert.equal(worst(evaluatePostgres(stats)), 'ok');
  assert.equal(worst(evaluatePostgres({ ...stats, connections: 85 })), 'warn');
  assert.equal(worst(evaluatePostgres({ ...stats, connections: 96 })), 'fail');
  assert.equal(worst(evaluatePostgres({ ...stats, seesAllSessions: false })), 'warn');
});

test('safe: URLs and errors never carry credentials', () => {
  const url = 'postgres://admin:p%40ss@db.example:5432/app?sslpassword=x';
  assert.equal(safeUrl(url), 'postgres://db.example:5432/app');
  const message = safeError(new Error(`cannot use ${url} with p@ss or p%40ss`), url);
  assert.doesNotMatch(message, /p@ss|p%40ss|admin/);
  assert.equal(safeUrl('not a url with secret'), '(unparseable URL)');
  assert.equal(safeUrl('https://admin:1234/secret@host'), '(unparseable URL)');
});

test('safe: control characters are removed and long text is capped', () => {
  assert.equal(clean('a\x1b[31mb\r\nc'), 'a [31mb  c');
  assert.equal(clean('x'.repeat(10), 3), 'xxx…');
});

test('safe: withTimeout rejects a stalled operation', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 10), /timed out after 10 ms/);
});

test('report: markdown escapes server-provided markup', () => {
  const out = render(
    [{ check: 'http', target: 'x', metrics: { v: '<b>|' }, findings: [] }],
    'markdown',
  );
  assert.match(out, /\\<b\\>\\\|/);
});
