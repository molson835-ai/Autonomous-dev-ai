# Phase 4 — durable task lifecycle and owner-control primitives

## Authorization model

- Tasks outside an active owner-approved goal remain proposed with owner_approved=false until the owner approves them through the owner-only control path.
- The server-owned approved-goal registry contains two exact development goals:
  - eBay inventory-audit development: goal ebay-inventory-audit-development, scope ebay_inventory_audit_development, path products/ebay-inventory-audit/.
  - Digital-product pipeline: goal eve-digital-product-pipeline, scope eve_digital_product_pipeline, exact approved_scope products/digital-products/. The former first-$100 goal is retired.
- Tasks linked to either exact goal may be created as queued with owner_approved=false and mission_authorized=false. The Worker validates the goal ID, allowed task type, scope ID, and project path at creation and revalidates them at claim, heartbeat, and scheduled wake-up.
- Agent-supplied metadata cannot create a new goal, change the registry, select an arbitrary scope ID, or enable legacy mission_authorized authority. Legacy mission-authorized records are revoked during Worker initialization.
- The digital-product goal allows only internal research, planning, development, testing, documentation, and maintenance within its exact workspace. The Worker requires approved_scope to equal products/digital-products/ exactly. Nonterminal unapproved tasks relying on the retired first-$100 goal are returned to proposed without deleting history.
- The owner alone handles all customer contact, publication, sales, negotiation, customer support, payments, commitments, and fulfillment. No task goal authorizes external or financial actions.
- Neither goal authorizes owner identity/credentials/accounts/devices/private data, financial-account access, payment acceptance or handling, purchases, spending, paid services, financial commitments, protected-branch merges, Production deployments, or work outside its approved project path.
- Every task remains traceable through an idempotency key, goal ID (when applicable), task type, checkpoint, result, and evidence references. The owner can inspect, pause, resume, or cancel tasks through the Owner Console.

## State machine and execution

proposed → queued → running → waiting → queued

A running task may instead become paused, succeeded, failed, or cancelled. Queued/waiting tasks may be paused or cancelled. Paused tasks require owner control to resume. Terminal states are immutable.

- One active task at a time.
- Three stale-run attempts maximum.
- Ten progress steps maximum per task.
- At most one task is claimed per scheduled invocation.
- Waiting tasks resume only when their persisted checkpoint time is due; the Worker alarm and daily schedule both revalidate eligibility.
- Task completion requires a result summary and concrete evidence references.
- No secrets belong in task metadata, checkpoints, or summaries.

## Verification

Pure lifecycle tests validate both exact goal authorizations and state transitions. Worker integration tests validate task creation, rejection of out-of-scope goals, claim, and scheduled wake-up eligibility. CI remains the required full verification before merge. No production behavior changes until a separately approved Worker deployment.


## Prerequisite-aware execution

Approved-goal task proposals may include `depends_on_task_ids`: an ordered list of at most 10 existing task IDs. Every prerequisite must be an authorized task in the same approved goal and project scope. The Worker persists this list with the task and binds it to the task idempotency key.

A dependent task is claimable only after every prerequisite is in the terminal-success state (`succeeded`). Missing, malformed, failed, cancelled, or otherwise incomplete prerequisites keep the task blocked. Scheduled alarm selection and the internal wake-up eligibility check apply the same prerequisite gate, so blocked work does not start a model session or consume a task attempt. Completing a prerequisite causes the Worker to recalculate the next eligible wake-up.

This first version intentionally supports same-goal dependencies only; cross-goal dependencies, automatic failure propagation, and parallel execution are not enabled.
