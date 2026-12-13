# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use
[private vulnerability reporting](https://github.com/XawierStudio/pairly-devtools/security/advisories/new)
on GitHub. Only the latest version receives fixes.

## Design

- Read-only. PostgreSQL queries run in a `READ ONLY` transaction with `statement_timeout`. Redis
  receives `PING` and `INFO`, plus the client library's `AUTH`, `CLIENT SETINFO` and,
  for a non-zero database, `SELECT`.
- Connection strings come from environment variables only, and HTTP URLs with credentials are
  refused.
- TLS certificates are verified even if `NODE_TLS_REJECT_UNAUTHORIZED=0` is set.
- Reports contain no userinfo, query string or fragment, and error messages have the connection
  string and password removed. PostgreSQL error
  messages can still name the database role.
- Control and format characters from servers are replaced before display.
- Report files get mode `0600`, and a symlink given as `--output` is refused.

## What to keep in mind

- A report names your hosts, ports, database path and server versions. Review it before sharing.
- HTTP URL **paths** are kept in reports. Do not share a report if a path contains a token.
- TLS for Redis and PostgreSQL follows the URL (`rediss://`, `sslmode=`). Without it, traffic is
  not encrypted.
- `http` requests whatever URL you pass, including internal addresses. Do not expose the CLI to
  untrusted input.
