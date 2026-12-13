# Contributing

Issues and pull requests are welcome.

```bash
npm ci
npm run lint
npm run typecheck
npm test
```

Tests against live servers are skipped unless `TEST_REDIS_URL` (Redis) or `TEST_DATABASE_URL` (PostgreSQL) is set. Use
throwaway instances only:

```bash
docker run --rm -d -p 127.0.0.1:16379:6379 redis:7-alpine
docker run --rm -d -p 127.0.0.1:15432:5432 -e POSTGRES_PASSWORD=test postgres:18-alpine
TEST_REDIS_URL=redis://127.0.0.1:16379 \
TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:15432/postgres npm test
```

## Rules for a change

- Checks stay read-only. Anything that writes to a target is out of scope.
- Every network operation has a timeout.
- Server-provided text goes through `clean`/`safeError`; targets go through `safeUrl`.
- Credentials are never accepted as arguments or printed.
- Put thresholds in a pure `evaluate*` function and test it.
- A new runtime dependency needs a reason in the pull request.

Use [Conventional Commits](https://www.conventionalcommits.org/).
