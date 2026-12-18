# Live memory and execution-engine verification

## Purpose

Separate production persistence checks from Eve-session continuity checks, and define the evidence required before claiming that the task execution engine is autonomous across closed-browser interruptions.

## Production memory round-trip workflow

Run `.github/workflows/verify-live-memory.yml` manually from GitHub Actions and enter exactly `VERIFY`.

The workflow uses the existing `cloudflare-production` GitHub environment and its `MEMORY_API_TOKEN` secret. It never prints the token. It writes one uniquely identified, clearly labeled verification experience, then performs two independent authenticated reads:

1. Exact `external_id` retrieval from `GET /v1/experiences`.
2. Keyword retrieval from `GET /v1/recall`.

The workflow compares the persisted record fields with the original payload and fails closed on any status, identifier, or content mismatch. Each run leaves one clearly labeled verification experience in the production history. This is intentional audit evidence; the Worker does not expose a delete endpoint for experiences.

This workflow proves that the configured production Worker accepts a write and can return the same persisted record in subsequent HTTP requests. It does **not** prove that Eve's model/runtime invokes memory tools correctly or that a separate Eve chat can retrieve the record. Those require a second, genuinely new Eve session and an observed `memory_recall` tool result.

## Execution-engine status

The existing engine already has:
- A bounded task state machine and server-side authorization checks.
- Atomic single-task claiming, a stale-running lease, and bounded retry/step budgets.
- A Durable Object task store and one-shot wake-up scheduling.
- An idempotent completed-step journal with stable step keys and request idempotency keys.
- Evidence-gated task completion and owner pause/resume/cancel controls.

The journal is currently an ordered list of completed steps. It does not yet model a declared dependency graph between planned steps. Do not represent a linear journal as dependency-aware scheduling.

## Dependency-aware execution: proposed acceptance contract

A future implementation should extend the existing task store, not add a parallel queue or scheduler. Before implementation, preserve these invariants:

1. Dependencies are declared before dependent work begins and are scoped to one task.
2. Every dependency must reference a known step key in the same task.
3. Unknown, duplicate, self-referential, and cyclic dependencies are rejected.
4. A step cannot be claimed or recorded complete until all declared prerequisites are durably complete.
5. Replaying an identical dependency declaration is idempotent; changing it after dependent work begins is rejected.
6. A blocked step reports the exact unmet prerequisite keys and remains resumable without consuming an attempt or progress step.
7. The dependency graph is bounded by the existing task step limit; no unbounded task fan-out or autonomous scope expansion is introduced.
8. Existing tasks and journals migrate safely with no loss or reinterpretation of completed records.
9. Tests cover out-of-order execution, missing prerequisites, cycles, duplicate declarations, conflicting updates, stale retries, and restart recovery.
10. The Owner Console exposes blocked prerequisites separately from quota stops, owner holds, and scheduled waits.

Do not deploy this feature until the migration, authorization, and recovery tests pass and the owner separately approves Worker Production deployment.

## Closed-browser production acceptance

A separate harmless, owner-approved test task is required to certify background execution:

- Record the task ID, exact goal/scope/path, run/session identifiers, and due checkpoint.
- Close the browser and verify that the Durable Object alarm dispatches the intended Production session.
- Confirm that the new session reads the existing step journal and reconciles it with the checkpoint and persisted artifacts.
- Verify an identical replay does not duplicate a completed step or create a second session.
- Verify the task pauses safely on unavailable tools, quota exhaustion, conflicting evidence, or owner intervention.
- Confirm terminal success only after all material objectives have independently verifiable evidence.

Until these observations are captured, report background execution as implemented and covered by isolated tests, but not live-certified.
