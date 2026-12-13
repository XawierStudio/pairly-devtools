# Planned use of OpenAI Codex

Nothing here is in place yet. Each item names what Codex would do and who decides.

| Area                  | Plan                                                                                     | Human gate                       |
| --------------------- | ---------------------------------------------------------------------------------------- | -------------------------------- |
| Code review           | First-pass review of every pull request against `CONTRIBUTING.md` rules                  | Maintainer approves and merges   |
| Security analysis     | Review changes to redaction, sanitising and query code; Codex Security if granted        | Maintainer triages findings      |
| Features              | Draft roadmap items with tests                                                           | Normal review                    |
| Maintenance           | Node.js release schedule updates, flaky test investigation                               | Normal review                    |
| Issue triage          | Suggest labels, ask for missing reproduction details                                     | Maintainer closes or prioritises |
| Pull request analysis | Summaries, missing tests, scope creep                                                    | Maintainer                       |
| Dependencies          | Explain Dependabot updates and breaking changes                                          | Maintainer merges                |
| Tests                 | Propose cases for thresholds and hostile server output; verify they fail without the fix | Normal review                    |
| Releases              | Draft changelog entries and release notes                                                | Maintainer tags and publishes    |
| Documentation         | Check that docs match `--help` and behaviour                                             | Normal review                    |

Safeguards: Codex gets no production credentials, pull requests from forks get no secrets, and
nothing is merged or released automatically.

## Intended community benefit

Faster first responses to contributors, more consistent review of security-sensitive code and
documentation that stays in step with the code. These are goals to measure (time to first response,
time to merge, reopened issues), not results.
