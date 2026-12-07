# Phase 4 — scheduled owner-approved work loop

## Current mission filter — digital product pipeline (2026-12-02)

The scheduled loop must follow the current owner-approved product-pipeline mission, which supersedes the legacy first-$100 revenue/customer-activity language in this historical design document. A scheduled task may research an opportunity, build a small digital product, verify it, and prepare/deliver the owner-ready package. It must not prospect, contact customers, publish offers, sell, negotiate, accept or handle payments, provide customer support, make customer commitments, or fulfill orders. The owner reviews and handles every downstream commercial action.

Product order: XLSX spreadsheet tools first; then original PDF puzzles/activity books with independently machine-verified answer keys; PDF printables/planners; and existing single-file HTML tools. Package each result with dated evidence and confidence/unknowns, the product file or supported durable owner-only download, draft listing copy, platform-compliance checklist, verification report, and a cost log including actual Neurons used where measurable. Free resources only; pause on exhausted or unknown quotas. No paid services, paid dependencies, subscriptions, or spend.

Before claiming or executing a task, the scheduled session must verify that the exact task type, goal ID, scope ID, and project path are authorized by the live Worker registry. This document and the new mission instructions do not change that registry. Do not select legacy customer-facing task types even if an older registry entry or queued task appears to permit them; pause such tasks for owner review. Do not create or widen a goal, self-approve, bypass task gates, access owner resources, or perform protected merges or Production deployments. If no exact authorized scope supports the product-pipeline step, prepare a proposal and wait for owner approval.


## Design

This adds one Eve-native schedule at agent/schedules/owner-approved-work-loop.ts:

- Cron: 0 14 * * * (daily at 14:00 UTC). The actual Vercel Preview build returned cron_jobs_limits_reached with the explicit message that this Hobby account is limited to daily Cron Jobs; an hourly expression is rejected.
- Each invocation starts a fresh Eve session; it does not resume the prior chat.
- The session claims at most one due task through task_claim_next, and only when it is individually owner-approved or linked to one of the active server-enforced approved goals, with mission_authorized=0.
- The active Worker registry still contains the eBay inventory-audit goal and the digital-product pipeline goal identifiers, with their exact scopes and paths. The digital-product goal is limited to the exact products/digital-products/ workspace. The former first-$100 goal has been retired; unapproved nonterminal tasks relying on it are returned to proposed during Worker initialization. The Worker validates exact goal ID, scope ID, task type, and project path. Standing mission authorization is disabled.
- The currently executable digital-product task types are limited to internal research, planning, development, testing, documentation, maintenance, and other explicitly allowlisted internal work within its exact project path. The current mission further limits that work to research, building, verifying, and preparing owner-ready product packages. Prospecting, outreach, public offers, sales, negotiation, customer support, operations, payments, and fulfillment are prohibited by mission policy and must never be selected.
- The current mission does not authorize prospect contact, customer responses, public offers, publication, sales, negotiation, payment handling, customer support, or fulfillment. These are owner-only actions even if a runtime tool or legacy task type becomes available. Eve prepares drafts and evidence for owner review and must not attempt or claim external actions.
- Queue read/write tools are disabled outside Vercel Production; Preview schedule invocations return a no-op without contacting the Production task store.
- It performs one bounded step, then records success, failure, or a checkpoint through task_transition.
- A safe continuation is scheduled by setting waiting with resume_after_seconds: 5; the task store persists next_run_at and the Cloudflare Durable Object alarm wakes the Production Eve endpoint when it is due. The existing daily Eve schedule remains a fallback for queued work and alarm-delivery failures.
- A waiting task without a continuation time remains blocked for owner input or a capability change.
- The task store's 30-minute stale-running lease recovers crashed or abandoned invocations, subject to the three-attempt limit. Durable Object alarms are one-shot and are re-armed from persisted due tasks; alarm retries reuse Eve's stable operationId so an uncertain HTTP response cannot create duplicate sessions.

## Host behavior

This Eve integration's daily fallback schedule runs once per day on the current Hobby deployment. Short continuations do not rely on Vercel Cron: the existing Cloudflare MemoryStore Durable Object uses its one-shot Alarms API to call a Production-only Vercel route after the persisted task deadline. That route validates the shared Worker credential, rechecks queue/task eligibility, obtains the Vercel-issued OIDC token from the Function request context, and starts Eve through its existing vercelOidc() channel. The session create request uses a stable operationId derived from task ID and deadline, making retries idempotent. Preview builds and non-Production routes fail closed.

Eve's schedule documentation confirms UTC execution, independent invocations, and no automatic retry after failed invocations. This project-specific Vercel deployment explicitly enforces the stricter Hobby daily limit. A continuation uses resume_after_minutes: 1320, and the next daily run reads the durable checkpoint. One daily schedule uses about 30 runs/month in each environment that carries it.

Sources:
- https://eve.dev/docs/schedules
- https://vercel.com/docs/cron-jobs/usage-and-pricing
- https://developers.cloudflare.com/durable-objects/api/alarms/

## Capability limits

The schedule only uses tools available in the deployed Eve runtime. At this stage:
- A task requires either individual owner approval or a goal ID and scope that match the Worker's server-owned approved-goal registry. The registry contains the exact eBay inventory-audit and first-$100 revenue goals described above. Legacy mission-authorized records are revoked during Worker initialization. The owner can pause the entire queue or an individual task through the separate owner console.
- General web search remains unavailable until the separate web-search capability is merged and a free provider key is authorized and configured.
- Local file editing, shell execution, and direct GitHub repository operations are not established as Eve runtime tools. Tasks requiring those capabilities must wait rather than be falsely marked complete.
- No owner-approval tool is exposed to Eve; owner credentials are never placed in its runtime.
- No outbound messaging or publishing tool is currently enabled. No future tool availability or legacy delegation changes this mission boundary; prepare drafts and evidence for owner review only.

## Safety

No task can self-approve or create a new approved goal. Tasks outside an active approved goal remain proposed until the owner individually approves their complete scope through the owner-only control path. Goal-authorized tasks remain visibly owner_approved=false and are eligible only when the Worker validates the exact goal ID, scope ID, task type, and project path. The schedule cannot approve, resume paused tasks, cancel, or expand task scope.

The current mission reserves all customer-facing and commercial activity to the owner. Tool availability, historical delegation, or a legacy task identifier does not grant Eve permission to perform those actions. Eve must not use the owner's identity, credentials, accounts, devices, payment methods, funds, credit, subscriptions, or private data. Payment acceptance/handling, financial-account access, purchases, paid services, spending, and financial commitments remain prohibited without separate explicit owner approval; personal funds and credit remain permanently off limits. Eve must stop before any quota or billing boundary that could create a charge. Protected-branch merges and Production deployments remain separately owner-gated. Eve pauses on explicit provider quota/rate-limit errors or unavailable capabilities. Runtime-wide model/tool usage metering is not yet wired into this schedule; the existing resource-budget module is policy-only. Therefore this schedule does not claim hard per-turn token/tool-call enforcement or live Vercel/Cloudflare quota monitoring.

## Activation

This PR changes instructions, tool descriptions, tests, and documentation only. It does not deploy the Worker or Production. The schedule can perform work only after the task-store code is deployed to Production and an eligible individually owner-approved or server-authorized goal task exists. Production deployment still requires explicit approval. A live closed-browser execution test is required before claiming background autonomy.

## Verification

CI verifies the Eve build, TypeScript, task-store tests, and the schedule contract. This does not prove a production schedule has fired or that a scheduled task completed.
