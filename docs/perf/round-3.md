# Performance, round 3

Round 1 (PR #12) tuned the queries and round 2 (PR #14) the Go side of
each request. Round 3 profiled the API again and then looked at the web
app and at CI. No migration, no new dependency, and no change to the
server binary, status codes, headers or JSON.

## How it was measured

- API: `BenchmarkHTTP` (fakes), `BenchmarkHTTPStore` and
  `BenchmarkReadPaths` (PostgreSQL 18 on localhost, the round 2
  fixtures), with CPU and allocation profiles from pprof and per
  statement times from `pg_stat_statements`.
- Web: the Vite build (chunk sizes, plus gzip at level 9 for totals),
  a sourcemap build to attribute the entry chunk's bytes to its sources,
  and a page timing script driving headless Edge over the DevTools
  protocol. The script signs in against a local API seeded with
  invented data (60 patients, 480 observations), loads each page with a
  full navigation and records the time to network idle, every request
  and any console error. It ran six interleaved runs of the old and new
  builds.
- Web tests: `npm test`, three interleaved runs per configuration.
- The machine is a Windows laptop with hybrid cores, so times vary by 10
  to 50 percent between runs; byte counts are exact.

## What the profiles showed

API, with the round 2 changes in place:

- With the database, a request is its round trips: token state, the
  query, and for PHI the audit insert and its commit. The statements
  themselves run in 0.02 to 0.2 ms.
- On the Go side, decoding the encrypted JSON resources is still the
  largest cost of a list page (out of scope, as in round 2). Encoding
  `time.Time` fields is about 15 percent of encoding a page, two thirds
  of it in encoding/json re-scanning the output of `MarshalJSON`. That
  is about 10 us per page, under 1 percent of a request with its
  database round trips; avoiding it means a new timestamp type in every
  model, so it was left alone.
- Per request middleware (headers, request ID, timeout, the log line)
  is about 50 allocations and has no single large cost.
- Database: the slow statements are the exact counts of large
  unfiltered lists, as in round 2 (`SELECT count(*) FROM audit_log` is
  105 ms at 200,000 rows here, mostly the start-up of parallel workers on
  Windows). Every other hot plan is an index scan of a few ms or less.

Web:

- The routes were already split: every page is its own chunk, and the
  entry chunk (149 kB, 57 kB gzipped) is mostly Vue, Vue Router and
  Pinia. About 4 kB of it was Vue's Options API, which no component uses.
- The CSS (97 kB, 15 kB gzipped) is the Tailwind utilities the app uses:
  every generated class appears in the sources.
- Requests: the pages already load independent data in parallel, share
  one health poll and one clock, and fetch each patient name once per
  session. There are no fonts or images to load beyond the SVG favicon.
- nginx already caches hashed assets for a year and revalidates
  `index.html` and `/config.js`. Precompressing at gzip level 9 would
  save under 1 percent against nginx's level 5.
- About half of each unit test run was jsdom being loaded again for each
  of the 33 test files.

## Changes and results

| Change | Before | After |
| --- | --- | --- |
| Options API compiled out of Vue (`features.optionsAPI: false`) | entry chunk 149.14 kB, 57.49 kB gzipped | 144.97 kB, 55.91 kB gzipped |
| JS transferred by the sign in page (timing script) | 69.0 kB | 67.5 kB |
| Unit tests in the `vmThreads` pool | 25.0 to 26.1 s | 11.8 to 16.0 s |

Page times on localhost did not change beyond noise. In the browser the
new build sent the same requests on every page as the old one and
logged no errors. Because the unit tests load a Vue build that ignores
the flag, ESLint's `vue/component-api-style` rule now rejects Options
API components in shipped sources.

## Measured, not changed

- Observation edit page: the patients for the picker are requested only
  after the observation arrives, one extra round trip. Requesting both
  together would also run an audited read of 100 patients when the
  observation fails to load, and nobody would see it. The app avoids
  PHI reads like that elsewhere, and on the lab network the round trip
  is a few ms.
- Patient names on the observation list and dashboard: one
  `GET /patients/{id}` per patient shown, so up to 20 for a page, each
  audited. Batching them needs an API filter by ID.
- Exact counts and `time.Time` encoding: see above.
- The gosec job builds gosec from source on each run (about 3 min cold
  on this laptop, a few seconds warm, against 19 s of analysis).
  Caching the binary would save runner time, but the job is not on the
  critical path: `Build image` waits for `Test`, which takes longer.
- CI wall time: the critical path is `Test` then `Build image`. Only
  building the image alongside the tests would shorten it, and that
  changes what a deploy waits for, so it was left for the owner.

## Follow-up ideas

- An `id` filter on `GET /patients` (several values, capped at a page),
  so a list page can name its patients in one request and one audit row.
- If the API is served cross-origin, every distinct URL with a bearer
  token needs a CORS preflight. Serving `/api` from the web origin
  through a reverse proxy removes them.
- Estimated or capped totals for the unfiltered lists, if the counts
  start to matter at production sizes.
