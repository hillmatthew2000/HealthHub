-- Indexes for list filters the web app runs on every dashboard load and
-- on the filtered list pages. This migration only adds indexes; it does
-- not change, move or drop anything.
--
-- The migrator runs each migration in a transaction, where CREATE INDEX
-- CONCURRENTLY is not allowed. A plain CREATE INDEX holds a SHARE lock
-- while it builds: reads continue, writes to that table wait. At the
-- current table sizes each build takes well under a second. The lock
-- timeout stops the migration, rather than queueing every writer behind
-- it, if a long transaction already holds the table; the migration then
-- rolls back and is retried on the next start.
SET LOCAL lock_timeout = '5s';

-- Observations by status, newest first: the dashboard's count of
-- preliminary results and the status filter on the observation list.
CREATE INDEX IF NOT EXISTS observations_status_effective_idx
    ON observations (status, effective_at DESC, id);

-- The audit trail filtered by resource type, newest first, in the same
-- order the audit list sorts by.
CREATE INDEX IF NOT EXISTS audit_log_resource_type_occurred_idx
    ON audit_log (resource_type, occurred_at DESC, id DESC);

-- Active (or inactive) patients, newest first: the dashboard's count of
-- active patients and the patient pickers, which list active patients.
CREATE INDEX IF NOT EXISTS patients_active_created_idx
    ON patients (active, created_at DESC, id);
