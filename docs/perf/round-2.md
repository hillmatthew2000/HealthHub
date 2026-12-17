# Backend performance, round 2

Round 1 (PR #12) tuned the queries: custom plans, filter indexes, one
round trip per list. Round 2 profiles the Go side of each request and
removes work that does not change any response. No migration, no new
dependency, no change to status codes, headers or JSON.

## How it was measured

- Benchmarks: `BenchmarkHTTP` (whole requests through the router with
  in-memory fakes), `BenchmarkHTTPStore` (the same requests on the real
  repositories and a test database), `BenchmarkReadPaths` (round 1's
  store benchmarks), and micro benchmarks next to each change
  (`BenchmarkUUIDCodec`, `BenchmarkDateJSON`, `BenchmarkScanRow`,
  `BenchmarkOpen`, `BenchmarkVerify`).
- Before and after binaries were run alternately, pinned to four logical
  CPUs, and compared with benchstat. The machine is a laptop with hybrid
  cores, so times vary by 10 to 50 percent between runs; B/op and
  allocs/op are exact.
- PostgreSQL 18 on localhost, invented data: 2,000 patients, 100,000
  observations and 200,000 audit events for the store benchmarks; 200
  patients and 2,000 observations for the HTTP ones.
- CPU and allocation profiles of the HTTP benchmarks with pprof.

To rerun:

```sh
export HEALTHHUB_TEST_DATABASE_URL=postgres://...   # any database the tests may create schemas in
go test ./internal/server -run '^$' -bench . -benchmem
go test ./internal/store -run '^$' -bench . -benchmem -benchtime 200x
```

## What the profiles showed

- pgx has no plan for `uuid.UUID`. Each ID parameter went through
  `driver.Valuer`: format a string, fail to encode it as binary, build an
  error, parse the string back. The 20 IDs in the audit row of a list page
  cost 43 us and 403 allocations. Scans formatted and re-parsed each ID.
- Every authenticated request decoded and checked its JWT again (about
  10 us, 65 allocations) and loaded the whole account for two fields.
- Decoding the encrypted JSON resource is about 80 percent of the cost of
  a row; AES-GCM is under 5 percent (the AEAD is already built once per
  process). A stored birth date failed an RFC 3339 parse on every read.
- `c.JSON` allocates a slice the size of each response.
- On the database side, the slow statements are the exact counts of
  large unfiltered lists, which no index makes cheaper.

## Results: whole requests (head vs. base, benchstat, n=6)

| Request | allocs/op | B/op |
| --- | --- | --- |
| profile, fakes | 126 -> 60 (-52%) | 14.9 -> 11.3 KiB |
| patient list (20), fakes | 243 -> 137 (-44%) | 52.7 -> 38.0 KiB |
| patient get, fakes | 136 -> 68 (-50%) | 16.5 -> 12.4 KiB |
| profile, database | 241 -> 106 (-56%) | 20.0 -> 13.8 KiB |
| patient list (20), database | 1923 -> 1170 (-39%) | 131.2 -> 85.9 KiB |
| patient get, database | 353 -> 171 (-52%) | 26.0 -> 17.6 KiB |
| observation list (20), database | 1766 -> 1093 (-38%) | 162.7 -> 118.6 KiB |
| patient's observations (20), database | 1111 -> 650 (-41%) | 94.7 -> 67.9 KiB |
| observation get, database | 348 -> 169 (-51%) | 26.5 -> 18.2 KiB |

Time on the fakes (CPU only): profile 39 -> 14 us, patient list 175 -> 69
us, patient's observations 207 -> 95 us (p < 0.05). With the database,
time is dominated by three round trips per request (account, query, audit
row) and is within noise, except the patient list: 1.16 -> 0.88 ms.

## Results: store reads (BenchmarkReadPaths)

| Read | allocs/op | B/op |
| --- | --- | --- |
| patients/list | 1094 -> 892 | 69.1 -> 52.6 KiB |
| observations/list | 1017 -> 854 | 95.8 -> 81.9 KiB |
| observations/patient-vitals-50 | 2030 -> 1669 | 191.4 -> 162.7 KiB |
| audit/list | 1230 -> 614 | 53.0 -> 35.3 KiB |
| audit/resource | 1659 -> 717 | 70.2 -> 43.1 KiB |

Query times are unchanged: the statements are the same.

## Measured, not changed

- Exact counts: `observations/list` (9 ms at 100,000 rows), the global
  category filter (20 ms) and the unfiltered audit trail (70 to 90 ms at
  200,000 rows, partly parallel worker start-up on Windows) scale with the
  table. Only estimated or capped totals would fix this, which changes
  the API.
- Indexes: every other hot plan is an index scan under 1.5 ms, so there
  is no migration 0005.
- JSON decoding of resources: the remaining per-row cost. A faster
  decoder means a new dependency or encoding/json v2, both out of scope.
- Connection pool: defaults (20 max, 2 min, 1 h lifetime) are
  configurable and not a bottleneck here.
