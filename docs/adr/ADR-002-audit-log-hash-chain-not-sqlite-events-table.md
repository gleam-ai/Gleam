# ADR-002: Append-only audit log via hash-chained JSONL, not a SQLite `events` table

- **Status**: Accepted (describes what is already implemented)
- **Date**: 2026-12-03
- **Deciders**: Gleam maintainers

## Context

系统方案 §5.5–§5.7 describes the audit trail as a SQLite `events` table: every
step appends a row, the table is made append-only by forbidding `UPDATE`/
`DELETE` at both the application layer and a SQLite trigger ("应用层 +
SQLite trigger 双保险"), and tamper-evidence comes from each row carrying a
`prevHash` that chains to the previous row.

The actual implementation that shipped (`internal/harness/safety/safety.go`,
built up over several PRs culminating in #132/#133) does not use a SQLite
table for this at all. It appends one JSON object per line to a plain file
(`AuditEntry` → `appendAuditLineLocked`), with the hash chain computed over
each entry's fields and `fsync`'d per line. `VerifyAuditChain` recomputes the
chain on demand; there is no SQLite schema, no trigger, and no `events`
table anywhere in `internal/harness/migrations/` (that directory's single
migration — `conversations`/`messages`/`settings`/`credentials` — is written
in Postgres syntax, `UUID`/`gen_random_uuid()`/`TIMESTAMPTZ`/`JSONB`, and is
unrelated to this audit trail; it predates or targets the cloud control
plane U3, not the local SQLite store the running agent actually opens).

This ADR exists because the divergence was never written down anywhere:
anyone reading 系统方案 and then grepping for an `events` table would
conclude the feature was never built, when in fact the goal the section
describes — an audit trail that cannot be silently altered — is met by a
different mechanism.

## Decision

The audit trail is a hash-chained, append-only JSONL file, not a SQLite
table with triggers. Concretely:

1. **Storage**: one `AuditEntry` JSON object per line, written with
   `os.O_APPEND`, path set by `Gate.SetAuditPath`.
2. **Tamper-evidence**: `computeAuditHash(prevHash, entry)` folds every
   persisted field (including `ElapsedMS`/`Egress`/`EgressBytes`, added
   after CodeRabbit's first review round on PR #132) into a SHA-256 chained
   to the previous entry's hash. `VerifyAuditChain` recomputes the whole
   chain and reports the first entry where it no longer matches.
3. **Failure handling**: a failed append is never silently dropped. It is
   held as `pendingRecovery` and the next `Record` call retries it by
   truncating back to the last known-good file boundary and rewriting the
   entry in full before accepting any new one — this closes the gap
   CodeRabbit's second review round found (continuing to advance the hash
   chain past a write that never actually landed on disk).
4. **No SQLite trigger exists for this**, because there is no SQLite table
   to protect: `UPDATE`/`DELETE` immutability is enforced by the file only
   ever being opened in append mode and by nothing in the codebase ever
   opening it for random-access writes.

## Consequences

### Positive Consequences

- Meets the actual requirement (系统方案's own stated goal: tampering must
  be detectable) without a dependency on SQLite's trigger semantics or a
  schema migration for every field added to the audit entry.
- A plain file is trivially exportable (`audit.export`) and diffable;
  recovery from a torn write (power loss mid-append) is a local truncate +
  rewrite, not a database repair.
- The hash chain already survives process restarts (`SetAuditPath` reads
  the file's last hash back in) and concurrent writers (chain computation
  and the file write happen under the same lock, so two `Record` calls
  cannot interleave their hashing and their disk order).

### Negative Consequences

- There is no SQL query surface over the audit log; filtering by
  `step_id`/time range is done in Go after `LoadAuditLog`/`LoadAuditLogStrict`
  parse the file, not via a `WHERE` clause. Acceptable at the current single
  local file's scale; would need revisiting if the audit log ever needs to
  live in, or be queried alongside, the SQLite store.
- `migrations/000001_initial_*.sql`'s Postgres-flavored schema remains in
  the repo without a table that's actually opened by the running Go binary
  at `internal/harness/migrations/migrator.go`'s call sites today. This
  ADR does not resolve that separately confusing fact; it is noted here only
  because it was the first thing anyone checking "is there really no events
  table" would run into, and it should not be mistaken for evidence that
  the audit trail is unimplemented.

## Alternatives Considered

### SQLite `events` table with an `UPDATE`/`DELETE` trigger (系统方案's original design)

Rejected implicitly by what was actually built, not by a deliberate
re-litigation at the time: the JSONL approach was simpler to get the hash
chain and crash-recovery semantics right for incrementally, across three
CodeRabbit review rounds, without also carrying a schema migration each
time a new field (e.g. `ElapsedMS`) needed to join the hash input. If a
future need for SQL-level querying over the audit log materializes, revisit
this decision rather than silently drifting further from 系统方案's text.

## References

- `internal/harness/safety/safety.go`: `AuditEntry`, `computeAuditHash`,
  `Record`, `appendAuditLineLocked`, `recoverFailedAppendLocked`,
  `VerifyAuditChain`, `LoadAuditLog`, `LoadAuditLogStrict`
- `internal/webui/security_handlers.go`: `handleSecurityAudit`,
  `handleSecurityAuditVerify`
- `internal/harness/migrations/000001_initial_up.sql`: the unrelated
  Postgres-syntax schema that does not define this audit trail
- 系统方案 §5.5 ("数据流" / 链路C) and §5.6–§5.7 (the original `events` table
  design this ADR documents the departure from)
