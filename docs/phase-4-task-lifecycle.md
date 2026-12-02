# Phase 4 — durable task lifecycle and owner-control primitives

## Authorization model

- Tasks outside an active owner-approved goal remain proposed with owner_approved=false until the owner approves them through the owner-only control path.
- The server-owned approved-goal registry contains two exact development goals:
  - eBay inventory-audit development: goal ebay-inventory-audit-development, scope ebay_inventory_audit_development, path products/ebay-inventory-audit/.
  - First-$100 revenue development: goal first-100-revenue-development, scope first_100_revenue_development, path products/first-100-revenue/.
- Tasks linked to either exact goal may be created as queued with owner_approved=false and mission_authorized=false. The Worker validates the goal ID, allowed task type, scope ID, and project path at creation and revalidates them at claim, heartbeat, and scheduled wake-up.
- Agent-supplied metadata cannot create a new goal, change the registry, select an arbitrary scope ID, or enable legacy mission_authorized authority. Legacy mission-authorized records are revoked during Worker initialization.
- The first-$100 goal includes internal research, market validation, pricing, product/service development, testing, documentation, marketing preparation, prospecting, outreach preparation, sales preparation, customer-support preparation, operations, and fulfillment planning within its exact project path.
- The owner's authorization for truthful prospect contact, genuine free-platform offers, and bounded customer responses is permission in principle. Actual external contact or publication requires a dedicated supported, audited runtime tool and an Eve-owned or separately authorized identity. No outbound messaging or publishing tool is currently enabled, so scheduled tasks must prepare drafts only and must not claim external actions occurred.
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
