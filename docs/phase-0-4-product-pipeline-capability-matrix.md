# Product-pipeline capability matrix

**Status snapshot:** 2026-12-13. **Source baseline:** `0bd9fc4d2650b33ca8cbcf9cc41d1e5caa7628ec`.

This matrix separates repository implementation from live Production verification. Source code, unit tests, a Worker route, and an owner UI are different capability levels. Nothing below should be interpreted as proof that a current Production deployment contains the same code or that a complete owner workflow has been exercised.

| Pipeline stage | Status | Evidence and limits |
|---|---|---|
| Research | Partial | `agent/tools/research_revenue_opportunity.ts` and `agent/tools/research_opportunity_evidence.ts` provide bounded discovery and supplied-URL retrieval; `docs/phase-4g-integrated-opportunity-research.md` describes limits. GDELT returns discovery leads, not verified demand. The public business-research host allowlist and technical-documentation allowlist are distinct. Independent corroboration and buyer validation remain owner-side. |
| Plan and selection | Partial | `agent/research/opportunity-evaluator.ts` implements deterministic heuristic triage from caller-supplied signals. It is not a proven autonomous end-to-end market-selection workflow or revenue forecast. |
| HTML and CSV generation | Implemented in source | `agent/tools/create_artifact.ts` creates validated standalone HTML artifacts; `agent/tools/create_csv_artifact.ts` creates bounded CSV artifacts. The Worker validates and persists each format under shared limits. Owner artifact list/detail/download/delete UI exists. Live Production verification remains separate. |
| Product-package schema and policy | Implemented in source | `agent/lib/product-package-policy.mjs` validates and canonicalizes `eve.product-package/v1`; readiness is derived by policy logic. Tests exist in `tests/product-package-policy.test.mjs`. Schema support does not create a complete product automatically. |
| Product-package metadata storage | Implemented in source | `memory/worker/src/index.ts` creates the `product_packages` table and internal create/read plus owner-authenticated list/detail/delete routes. Packages share the existing 20-record / 1 MiB / 64 KiB per-record limits with HTML and CSV artifacts. Worker tests exist in `memory/worker/test/product-package-store.test.ts`. PR #193 is closed and its implementation is present in the inspected source baseline. Live Production Worker activation is not established by this matrix. |
| XLSX generator and independent verifier | Implemented in source | `agent/lib/inventory-workbook-generator.mjs` generates the registered `xlsx-inventory-checker@1.0.0` workbook and reopens the emitted bytes to verify sheets, values, formulas, and prohibited features. `tests/inventory-workbook-generator.test.mjs` and `tests/product-generator-registry.test.mjs` cover the implementation. It is a specific inventory workbook generator, not a general spreadsheet factory. |
| Owner-authenticated XLSX regeneration/download | Implemented in source | `apps/web/app/api/owner/product-packages/[id]/download/route.ts` reads an exact stored package, regenerates with the registered XLSX generator, independently verifies it, compares SHA-256, and streams the file to the verified owner. Tests exist in `tests/product-package-download.test.mjs`. This is not proof of live Production operation. |
| Eve-facing package creation tool | Missing from inspected baseline; implementation in open PR #229 | No tool exists on the inspected baseline. PR #229 adds a deferred task-scoped XLSX package creation tool, but it is not merged into `main` or deployed. |
| Owner Console package review UI | Missing from inspected baseline; implementation in open PR #230 | The baseline Owner Console has no package list/detail view. PR #230 adds the owner review UI and private download, stacked on PR #229; it is not merged or deployed. |
| Complete product package workflow | In progress; open PRs #229 and #230 | The baseline contains schema, metadata storage, XLSX generator, independent verifier, and owner download route separately. PR #229 adds agent creation/read-back; PR #230 adds Owner Console review and private draft preview. Both remain unmerged, and live end-to-end Production behavior is unverified. |
| PDF puzzles, activity books, planners, and worksheets | Missing | No registered deterministic PDF generator or independent PDF content/answer-key verifier is evidenced. Schema format enums are not generator support. |
| ZIP / multi-file package download | Missing / deferred | No verified ZIP package delivery path. Do not claim a complete ZIP is available. |
| Autonomous execution and recovery | Partial | Durable tasks, approved-goal enforcement, checkpoints, and scheduled execution exist. Recent owner-console evidence showed zero queued tasks and multiple paused/review-required records. Successful source-level task infrastructure does not establish reliable end-to-end product creation. |

## Key implementation references

- Product boundaries: [`docs/eve-product-pipeline-scope.md`](eve-product-pipeline-scope.md)
- Package schema and readiness policy: [`docs/phase-3-product-package-schema.md`](phase-3-product-package-schema.md), [`agent/lib/product-package-policy.mjs`](../agent/lib/product-package-policy.mjs)
- Package storage: [`docs/phase-3a-package-storage-delivery-design.md`](phase-3a-package-storage-delivery-design.md), `memory/worker/src/index.ts`
- Generator: [`docs/inventory-xlsx-generator.md`](inventory-xlsx-generator.md), `agent/lib/inventory-workbook-generator.mjs`
- Owner download: `apps/web/app/api/owner/product-packages/[id]/download/route.ts`, `apps/web/lib/product-package-download.mjs`
- Current digital-product workspace boundary: [`docs/eve-digital-product-workspace.md`](eve-digital-product-workspace.md)

## Historical baseline (2026-12-02)

The previous Phase 0.4 snapshot correctly described the state at that time: XLSX generation and package storage had not yet been implemented. Those historical statements are superseded by the source-level capabilities recorded above. The earlier owner-session observations—empty memory recall, unavailable experience recording in that session, and limited source-retrieval tests—remain historical observations only; they are not a current Production diagnostic.

## Open implementation PRs (not merged or deployed)

- [PR #228](https://github.com/molson835-ai/Autonomous-dev-ai/pull/228): this documentation reconciliation.
- [PR #229](https://github.com/molson835-ai/Autonomous-dev-ai/pull/229): task-scoped XLSX package creation, independent verification, manifest persistence/read-back, and marketplace-readiness safeguards.
- [PR #230](https://github.com/molson835-ai/Autonomous-dev-ai/pull/230): Owner Console package review and private owner-only XLSX draft/ready download; stacked on PR #229.

The implementation PRs are separate from this source-baseline snapshot. Merge order is PR #228 and PR #229 first, then PR #230. No merge or deployment is implied by these links.

## Next implementation sequence

1. Reconcile documentation with the current source implementation (this PR).
2. Add the Eve-facing product-package creation/read-back tool, gated by the existing digital-product workspace and write controls.
3. Add Owner Console package list/detail review and connect the existing authenticated XLSX download route.
4. Run one end-to-end acceptance test using synthetic data, without deploying or changing Worker/Production configuration.
5. Implement deterministic PDF generation and an independent PDF checker as a later, separate project.
6. Improve research evidence quality and autonomous task reliability without widening permissions.

## Non-negotiable boundaries

- Work only within the approved internal development scope and existing authorized repository paths.
- No paid APIs, subscriptions, trials, metered fallbacks, new paid dependencies, or spending.
- No customer contact, outreach, publication, marketplace listing, selling, payments, or fulfillment.
- No protected-branch merge, Production deployment, Cloudflare Worker deployment, permission widening, authentication changes, or financial-boundary changes without separate explicit approval.
- Research leads and synthetic tests never establish demand, customer validation, sales, or revenue.
- Keep package creation owner-reviewable; a ready package is not permission to publish.
