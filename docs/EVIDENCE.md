# Evidence

Snapshot of **pairly-devtools only**, taken 2026-12-13 before the first push of the code.

| Claim                        | Result                                                                       | How to verify                                                    |
| ---------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Tests                        | 22 total: 22 pass with live Redis and PostgreSQL; 20 pass and 2 skip without | `npm test` (see `CONTRIBUTING.md`)                               |
| Node.js versions             | 22/22 pass on 22, 24 and 26 (local)                                          | CI matrix after the first push                                   |
| Coverage, with live services | 94.7% lines, 83.7% branches, 87.8% functions                                 | `npm run test:coverage`                                          |
| Dependency audit             | `npm audit`: 0 known vulnerabilities                                         | `npm audit`                                                      |
| Security audit               | No independent audit has been done                                           |                                                                  |
| CI and CodeQL                | Configured, **never run yet**                                                | Actions tab                                                      |
| Public history               | One commit (initial), 0 stars, 0 forks, 0 issues                             | [API](https://api.github.com/repos/XawierStudio/pairly-devtools) |
| npm                          | Not published                                                                | `npm view pairly-devtools`                                       |
| Releases                     | None                                                                         | Releases page                                                    |
| External usage or feedback   | None                                                                         |                                                                  |

![Test run](assets/tests.svg)

## Problems found and handled while building

- Argument parser errors echo the offending argument, which could be a password. They are replaced
  with a generic message, and a test covers it.
- `Location` headers can carry tokens. Query strings are removed from redirect targets.
- A monitoring role without `pg_read_all_stats` silently sees less. The check now says so.
