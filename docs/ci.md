# Continuous integration

All workflows live in `.github/workflows/`. Each one cancels an older run
for the same branch or pull request when a new commit arrives, and caches
its dependencies (Go modules and build cache, npm).

## Workflows and jobs

| Workflow | File | Job (check name) | What it does | Typical time |
| --- | --- | --- | --- | --- |
| CI and Deploy | `deploy.yml` | `Test` | gofmt, `go vet`, `go test -race` with coverage against a postgres:18 service, so the store integration tests run | about 2 min |
| | | `Lint` | golangci-lint with the repository config | about 30 s |
| | | `Security scan` | gosec, uploaded to code scanning | about 1 min |
| | | `Build image` | builds the API image and scans it with Trivy; runs after the three jobs above | about 1.5 min |
| | | `Deploy (development)`, `Deploy (production)` | skipped unless the `ENABLE_AWS_DEPLOY` variable is `true` | skipped |
| Web | `web.yml` | `Lint, typecheck, test and build` | `npm ci`, ESLint, vue-tsc, Vitest and the Vite build in `web/` | about 45 s |
| | | `Container image` | builds the web image and smoke tests its runtime config and SPA fallback | about 30 s |
| Migrations | `migrations.yml` | `Migrations from scratch` | applies every migration to an empty postgres:18 database and verifies the result (see below) | about 1 min |
| Infrastructure | `terraform.yml` | `Validate` and the plan and apply jobs | Terraform checks, only for changes under `deployments/terraform/`; plan and apply run by hand | not required |

The times are wall clock per job from recent runs on `ubuntu-latest`; the
whole CI and Deploy workflow takes about 3.5 min because `Build image` waits
for the other three jobs.

`Test` and `Lint, typecheck, test and build` write the number of passed,
failed and skipped tests to the job summary page of each run.

## Pull requests and pushes

| Workflow | Pull requests | Pushes |
| --- | --- | --- |
| CI and Deploy | into `main` | `main` and `develop` |
| Web | every pull request, whatever it changes | `main` |
| Migrations | into `main` | `main` |
| Infrastructure | into `main`, only when Terraform files change | `main`, only when Terraform files change |

Web runs on every pull request, backend only ones included, so its checks
always report and can be required.

## Required checks for main

Require these status checks on `main`:

- `Test`
- `Lint`
- `Security scan`
- `Build image`
- `Lint, typecheck, test and build`
- `Container image`
- `Migrations from scratch`

Do not require the two Deploy jobs (skipped on pull requests) or the Trivy
code scanning check.

## Migration verification

`Migrations from scratch` starts a throwaway postgres:18 service with
credentials that exist only inside the job, builds the server and runs
`.github/scripts/verify-migrations.sh`. The script:

1. checks the database has no tables, so every migration applies from scratch;
2. runs `server migrate` and expects it to apply one migration per file in
   `internal/store/migrations` (the count comes from the files);
3. compares `schema_migrations` (version and name) with the files;
4. checks that the indexes from `0004_list_filter_indexes.sql`
   (`observations_status_effective_idx`,
   `audit_log_resource_type_occurred_idx`, `patients_active_created_idx`)
   exist and that `pg_index.indisvalid` is true;
5. runs `server migrate` again and expects it to apply nothing and exit 0.

Any failed check stops the job with a message naming it. `server migrate`
loads the full configuration, so the script generates a random JWT secret
and encryption key for the run; it needs no repository secrets.

### Running it locally

You need bash, Go, psql and an empty database. With Docker:

```sh
docker run -d --name hh-migrations -e POSTGRES_USER=ci -e POSTGRES_PASSWORD=ci \
  -e POSTGRES_DB=scratch -p 127.0.0.1:5433:5432 postgres:18
# wait until: docker exec hh-migrations pg_isready -U ci
DATABASE_URL='postgres://ci:ci@127.0.0.1:5433/scratch?sslmode=disable' \
  .github/scripts/verify-migrations.sh
docker rm -f hh-migrations
```

With a PostgreSQL server you already run, create a new database for each
attempt (`createdb migrations_scratch`) and point `DATABASE_URL` at it; the
script refuses a database that already has tables. Set `SERVER_BIN` to use
a server binary you built yourself instead of building one.
