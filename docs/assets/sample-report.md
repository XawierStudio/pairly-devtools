# Diagnostic report

5 ok, 2 warnings, 0 failures

## node: linux/x64

- **OK** Node.js 26 is supported until 2029-04-30

| Metric | Value |
| --- | --- |
| version | v26.12.1 |
| heapLimitMb | 2144 |
| memoryLimitMb | none |

## http: https://example.com/

- **OK** HTTP 200
- **OK** TLS certificate valid for 71 more days
- **WARN** Missing Strict-Transport-Security header
- **WARN** Missing X-Content-Type-Options: nosniff header

| Metric | Value |
| --- | --- |
| status | 200 |
| dnsMs | 78 |
| tcpMs | 87 |
| tlsMs | 102.4 |
| ttfbMs | 117.3 |

## redis: redis://127.0.0.1:16399

- **OK** Memory usage 2% of maxmemory

| Metric | Value |
| --- | --- |
| version | 7.4.8 |
| pingMedianMs | 5.78 |
| usedMemory | 1.09M |
| connectedClients | 1 |
| uptimeDays | 0 |

## postgres: postgres://127.0.0.1:15499/postgres

- **OK** Connections at 1% of non-reserved connections

| Metric | Value |
| --- | --- |
| version | 18.7 |
| statsQueryMs | 12.52 |
| connections | 1/97 |
| databaseSizeMb | 7.6 |
| cacheHitRatio | 95.6 |
