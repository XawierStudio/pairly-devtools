import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { run } from '../src/cli.js';

let server: http.Server;
let base: string;

before(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/hang') return;
    response.writeHead(request.url === '/down' ? 503 : 200).end('body');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

async function cli(args: string[], env: Record<string, string | undefined> = {}) {
  let stdout = '';
  let stderr = '';
  const code = await run(args, {
    env,
    color: false,
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
  });
  return { code, stdout, stderr };
}

test('http: healthy endpoint exits 0 and hides the query string', async () => {
  const { code, stdout } = await cli(['http', `${base}/?token=secret`]);
  assert.equal(code, 0);
  assert.match(stdout, /HTTP 200/);
  assert.doesNotMatch(stdout, /secret/);
});

test('http: --strict turns warnings into a failure', async () => {
  assert.equal((await cli(['http', base, '--strict'])).code, 1);
});

test('http: server errors, timeouts and refused connections exit 1', async () => {
  assert.equal((await cli(['http', `${base}/down`])).code, 1);
  const hung = await cli(['http', `${base}/hang`, '--timeout', '100']);
  assert.equal(hung.code, 1);
  assert.match(hung.stdout, /timed out after 100 ms/);
  assert.equal((await cli(['http', 'http://127.0.0.1:1'])).code, 1);
  assert.equal((await cli(['http', 'ftp://example.com'])).code, 1);
});

test('usage errors exit 2 without echoing arguments', async () => {
  for (const args of [
    [],
    ['nope'],
    ['http'],
    ['redis'],
    ['redis', 'redis://u:hunter2@host'],
    ['redis://u:hunter2@host', 'x'],
    ['redis', '--redis-env', 'redis://u:hunter2@host'],
    ['postgres', '--postgres-env', 'postgres://u:hunter2@host/db'],
    ['node', '--password=hunter2'],
    ['node', '--timeout', '0'],
    ['node', '--format', 'xml'],
    ['all', '--redis-env', 'MISSING_VARIABLE'],
    ['http', 'https://u:hunter2@example.com'],
  ]) {
    const { code, stdout, stderr } = await cli(args);
    assert.equal(code, 2, args.join(' '));
    assert.doesNotMatch(stdout + stderr, /hunter2/);
  }
});

test('json report is written to a private file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devtools-'));
  try {
    const file = join(dir, 'report.json');
    // The node check depends on the clock, so assert on the report, not on a zero exit.
    assert.notEqual((await cli(['all', base, '--format', 'json', '--output', file])).code, 2);
    const report = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(
      report.results.map((r: { check: string }) => r.check),
      ['node', 'http'],
    );
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a report is never written through a symlink or into a missing directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devtools-'));
  try {
    const target = join(dir, 'target');
    const link = join(dir, 'link');
    await writeFile(target, 'keep');
    await symlink(target, link);
    for (const output of [link, join(dir, 'missing', 'r.txt')]) {
      const { code, stdout, stderr } = await cli(['http', base, '--output', output]);
      assert.equal(code, 2);
      assert.match(stdout, /HTTP 200/);
      assert.match(stderr, /could not write the report/);
    }
    assert.equal(await readFile(target, 'utf8'), 'keep');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('unreachable services fail without leaking the password', async () => {
  const env = {
    REDIS_URL: 'redis://:hunter2@127.0.0.1:1',
    DATABASE_URL: 'postgres://u:hunter2@127.0.0.1:1/db',
  };
  for (const command of ['redis', 'postgres']) {
    const { code, stdout } = await cli([command, '--timeout', '1000'], env);
    assert.equal(code, 1, command);
    assert.match(stdout, /check failed/);
    assert.doesNotMatch(stdout, /hunter2/);
  }
});

// CI provides both services; locally these are skipped unless the variables are set.
for (const [command, variable] of [
  ['redis', 'TEST_REDIS_URL'],
  ['postgres', 'TEST_DATABASE_URL'],
] as const) {
  const url = process.env[variable];
  test(
    `${command}: reports on a live server`,
    { skip: !url && `${variable} not set` },
    async () => {
      const env = { REDIS_URL: url, DATABASE_URL: url };
      const { code, stdout } = await cli([command, '--format', 'json'], env);
      assert.equal(code, 0, stdout);
      const [result] = JSON.parse(stdout).results;
      assert.ok(result.metrics.version);
    },
  );
}
