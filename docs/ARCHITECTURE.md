# Architecture

```mermaid
flowchart LR
  CLI[cli.ts] --> N[checks/node]
  CLI --> H[checks/http]
  CLI --> R[checks/redis]
  CLI --> P[checks/postgres]
  N & H & R & P --> CR[CheckResult]
  CR --> REP[report.ts: text, JSON, Markdown]
```

| File              | Role                                                           |
| ----------------- | -------------------------------------------------------------- |
| `src/cli.ts`      | Argument parsing, orchestration, exit status                   |
| `src/checks/*.ts` | One check each: collect data, then a pure `evaluate*` function |
| `src/safe.ts`     | Output sanitising, redaction, timeouts                         |
| `src/report.ts`   | Rendering                                                      |
| `src/types.ts`    | Shared result types                                            |

Decisions:

- **Collection and judgement are separate**, so thresholds are unit-tested without servers.
- **A check never throws.** Failures become `fail` findings, so one unreachable service does not
  hide the others.
- **Network checks run concurrently**, each on a fresh connection.
- **Two runtime dependencies**, `pg` and `redis`. HTTP, argument parsing and tests use Node.js
  built-ins.
- **Transaction-local settings** in PostgreSQL, so nothing persists on a pooled connection.
