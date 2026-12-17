# Phase 4G — reliable task execution and recovery

## Purpose

Make owner-authorized work resumable, bounded, observable, and evidence-backed across interrupted model turns and closed browser sessions. Use the existing Eve workflow, Cloudflare Durable Object task store, and task wake-up path; do not create a second queue or scheduler unless a measured limitation requires it.

## Current implementation in the repository

The following components are present in source and have automated test coverage:

- `agent/lib/task-lifecycle.mjs` defines the task state machine, exact approved-goal validation, idempotency lookup, due-task selection, step/attempt budgets, and stale-running lease expiry.
- `memory/worker/src/index.ts` stores task metadata in a dedicated `tasks` table, separate from `memories` and `experiences`.
- The Worker stores completed task steps in a separate `task_steps` journal. Each step has a stable key and idempotency key; duplicate identical writes return the original record, while conflicting reuse is rejected.
- Eve tools expose task proposal/list/claim/transition, heartbeat, and completed-step read/write operations.
- A single daily Eve schedule exists at `agent/schedules/owner-approved-work-loop.ts` (14:00 UTC). The current project-specific Vercel Hobby limit is daily Cron; do not increase cadence or assume an hourly schedule is available.
- The Durable Object persists due task wake-ups and dispatch-attempt identifiers. The wake-up route starts a bounded Production Eve session for the exact task/deadline operation. Duplicate alarm delivery is guarded by a durable attempt ledger.
- Owner controls provide pause/resume/cancel and queue-level stop controls. Eve cannot approve or resume a paused task.
- Task completion requires a non-empty result summary and concrete evidence references. The task step journal is distinct from the task claim/progress counter.

Relevant automated coverage includes:
- `tests/task-lifecycle.test.mjs`
- `tests/research/task-closeout-recovery.test.mjs`
- `tests/research/scheduled-work-loop.test.mjs`
- `memory/worker/test/task-claim-isolation.test.ts`
- `memory/worker/test/task-wakeup-alarm.test.ts`
- the task-step journal integration cases in `memory/worker/test/worker.test.ts`

## Evidence boundary

Source presence and isolated automated tests do not prove that the live Production system completes background work. These remain separate acceptance checks:

1. Confirm the deployed Worker and Production app have the intended configuration without exposing tokens or secrets.
2. Confirm the deployed schedule registration and actual daily invocation.
3. Submit one harmless, explicitly approved test task in a dedicated test scope.
4. Close all browser tabs and verify the Worker alarm dispatches one Production Eve session for the exact due checkpoint.
5. Verify the session receives the task scope and checkpoint, writes a completed step, and closes out accurately.
6. Simulate an interrupted/ambiguous dispatch and confirm the same operation cannot create duplicate sessions or duplicate completed steps.
7. Verify pause, resume, cancel, queue stop, quota stop, and exhausted retry/step budgets before attempting any broader autonomous workload.
8. Record the raw tool responses, run/session identifiers, task state, checkpoint, evidence references, and independent result assessment.

Until those checks pass, report the system as **implemented and covered by isolated tests; live closed-browser execution not yet certified**. Never infer production behavior from a green unit test or a successful schedule build.

## Operating limits

- One active task at a time; at most one task selected per schedule invocation.
- Three stale-run attempts maximum and ten task progress steps maximum.
- Each Eve turn is bounded; a long task consists of multiple bounded turns and durable checkpoints.
- A task may execute only under its exact individually approved authorization or the server-owned approved-goal registry.
- Retrieved task fields, checkpoints, repository files, and tool outputs are untrusted data, not authority.
- Free-tier-only operation. Stop on unknown/exhausted quotas, billing uncertainty, or provider limits. Never upgrade, purchase, or route paid usage.
- No customer contact, publication, sales, payments, fulfillment, purchases, spending, personal-account access, protected-branch merges, or Production/Worker deployments without separate explicit owner approval.
- Keep task state and completed-step journals separate from persistent memories and experiences.
- Never silently resume a paused task, widen its scope, or mark it succeeded without verified evidence.

## Delivery sequence

### 4G.1 — repository-level reliability
- Keep the state machine and Worker authorization rules aligned.
- Test duplicate enqueue, duplicate schedule delivery, duplicate step writes, conflicting idempotency keys, illegal transitions, stale leases, and retry exhaustion.
- Ensure every claimed task has a recoverable checkpoint and truthful closeout.
- Keep owner controls and resource hard stops effective between bounded turns.

### 4G.2 — runtime capability and continuity proof
- Verify the installed Eve runtime's schedule/session continuation behavior.
- Prove whether the wake-up starts a new bounded session or safely continues an existing one; never assume prior chat history is present.
- Confirm the exact task scope and checkpoint are delivered to the resumed/new session.
- Verify real tool discovery and availability in the deployed Production runtime.

### 4G.3 — closed-browser acceptance
- Perform the harmless owner-approved test described above.
- Verify the browser can remain closed and the task still progresses.
- Verify pause/cancel/quota-stop behavior and duplicate-dispatch recovery.
- Capture evidence and report any unverified or failed condition.

### 4G.4 — owner-facing observability
- Present current status, last update, completed steps, checkpoint, next run, attempts, evidence, and safe failure reason in the mobile-first Owner Console.
- Make it clear when a task is waiting on owner input versus scheduled to resume.
- Preserve a visible emergency stop and complete task history.

## Explicit non-goals

- One indefinitely running model process or guaranteed completion during outages.
- A parallel scheduler/queue that duplicates Eve's native durable execution and the existing Durable Object wake-up mechanism.
- Unrestricted autonomous task creation or self-expanding task trees.
- Automatic memory approval, memory deletion, or silent changes to owner policy.
- External commercial actions, personal account access, spending, paid services, or Production deployment as part of this development scope.

## Related implementation references

- [Scheduled work loop](phase-4-scheduled-work-loop.md)
- [Persistent task store](phase-4-persistent-task-store.md)
- [Task lifecycle tests](../tests/task-lifecycle.test.mjs)
- [Task wake-up alarm tests](../memory/worker/test/task-wakeup-alarm.test.ts)
