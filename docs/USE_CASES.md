# Use cases

These are intended uses, not reports of adoption. No external users are known yet.

**Post-deploy smoke check.** `pairly-devtools http https://example.com/health` exits 1 on an error
status, TLS failure or timeout.

**Scheduled certificate check.** With `--strict`, a certificate under 14 days fails the job (so does
any other warning).

```yaml
# Run from a checkout of this repository after `npm ci`.
- run: node dist/src/cli.js http https://example.com --strict
```

**Incident first look.** `pairly-devtools all https://example.com` gives runtime and endpoint state and, when their URL variables are
set, Redis and PostgreSQL state in one place.

**Attaching context to an issue.** `--format markdown` produces a report to paste after reviewing
the hostnames in it.
