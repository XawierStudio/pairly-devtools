# pairly-devtools

Read-only health diagnostics for a web application's Node.js runtime, HTTP endpoints, Redis and
PostgreSQL, as one command with a CI-friendly exit code.

**Status: 0.1.0, not yet released and not published to npm.**

![Probing two HTTPS endpoints](docs/assets/http.svg)

## Install

Requires Node.js 22 or newer.

```bash
git clone https://github.com/XawierStudio/pairly-devtools.git
cd pairly-devtools
npm ci          # also builds
npm link        # puts `pairly-devtools` on your PATH
```

## Use

```bash
pairly-devtools node
pairly-devtools http https://example.com https://api.example.com/health

# REDIS_URL and DATABASE_URL come from your environment
pairly-devtools all https://example.com
pairly-devtools all --format markdown --output report.md
```

Set `REDIS_URL` (`redis://user:password@host:6379`) and `DATABASE_URL`
(`postgres://user:password@host:5432/app`) from your secret manager or an env file, not by typing
passwords into a shell. `--strict` makes warnings fail the run.

| Exit status | Meaning                                     |
| ----------- | ------------------------------------------- |
| 0           | No check failed                             |
| 1           | A check failed (or warned, with `--strict`) |
| 2           | Usage or output error                       |

![Node.js, Redis and PostgreSQL against local test containers](docs/assets/services.svg)

The images are terminal renderings of real captured output, produced by
[`scripts/render-terminal.mjs`](scripts/render-terminal.mjs). A full Markdown report is in
[`docs/assets/sample-report.md`](docs/assets/sample-report.md). Also:
[all options](docs/assets/help.svg), [the `node` check](docs/assets/node.svg).

## What is checked

| Command    | Looks at                                            | Fails on                                             | Warns on                                                                                                                           |
| ---------- | --------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `node`     | version, heap and memory limits, risky env settings | end-of-life Node.js lines, disabled TLS verification | unsupported lines, end of life within 180 days, release newer than the built-in schedule, inspector, heap above memory limit       |
| `http`     | status, DNS/TCP/TLS/TTFB, certificate, two headers  | 4xx/5xx, TLS or network error, timeout               | redirect, slow response, certificate under 14 days, missing HSTS or `nosniff`, plain HTTP                                          |
| `redis`    | `PING`, `INFO`                                      | failed persistence, broken replication link          | no `maxmemory`, memory at 90% or more, evictions, rejected connections                                                             |
| `postgres` | statistics views                                    | non-reserved connections at 95% or more              | connections at 80%, cache hit ratio under 90%, sessions idle in transaction or queries over 60 s, role without `pg_read_all_stats` |

## Least privilege

```text
# Redis ACL
ACL SETUSER monitor on >PASSWORD +ping +info +select
```

```sql
-- PostgreSQL
CREATE ROLE monitor LOGIN PASSWORD '...';
GRANT pg_read_all_stats TO monitor;
```

## Limits

- One-shot checks: no daemon, history or alerting.
- `node` describes the process running the CLI, so run it in the same container or host as your app.
- `http` sends a single `GET`, does not follow redirects and does not read the body.
- Redis Cluster and Sentinel are not handled.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Use cases](docs/USE_CASES.md) ·
[Evidence](docs/EVIDENCE.md) · [Project impact](docs/PROJECT_IMPACT.md) ·
[Maintainer](docs/MAINTAINER.md) · [Codex usage plan](docs/CODEX_USAGE_PLAN.md) ·
[Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) ·
[Security](SECURITY.md)

## Licence

[MIT](LICENSE)
