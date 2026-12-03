# Phase 1.3 — legacy mission and work-item reconciliation

**Prepared:** 2026-12-02  
**Governing decision:** the December 2 Eve Transition Plan and the governing mission addenda in PR #186. Eve researches opportunities, builds and verifies small digital products, and delivers complete review packages to the owner. The owner alone decides whether to publish and handles all customer contact, selling, payments, and fulfillment.

This document records how older work is treated. It does not grant runtime permissions, change the Worker goal/task registry, resume or pause queue records, merge code, or deploy Production.

## Disposition of older pull requests

### PR #34 — earn-before-spend operating policy

**Disposition: do not merge this PR.**

The PR's financial safeguards contain useful principles (free-only operation, no personal funds or credit, cleared-revenue accounting, reserves, and exact approval for expenses). Its central delegation of independent publishing, marketing, sales, prospect outreach, customer response, and fulfillment conflicts with the current product-pipeline mission. The December 2 plan is stricter: Eve does not perform customer-facing or financial activity. Retain compatible cost, evidence, and personal-funds safeguards; do not import its sales permissions or old revenue experiment workflow.

### PR #44 — autonomous skill growth and approval boundaries

**Disposition: do not merge this PR as a whole.**

Its customer-contact/publication text is superseded. It also contains a separate skill-growth policy helper and tests. That code is not required for the current product pipeline and has not been reviewed here against the current mission, runtime tool registration, and security boundaries. If skill-growth automation is needed later, review and port only a narrowly scoped component in a separate PR. No skill integration, dependency installation, tool activation, or permission expansion is authorized by this reconciliation.

### PR #48 — validation-only task/Worker integration

**Disposition: do not merge this validation PR.**

The PR itself says it is not a substitute for the staged review sequence. The referenced PRs #45, #46, and #47 are already merged individually. PR #48 still combines a broad set of changes across CI/deployment workflows, OAuth/owner console, Worker task authorization, task lifecycle, and quota enforcement. Any remaining changes on its branch must be identified and reviewed individually; this validation branch is not a safe merge candidate and is not needed to adopt the product-pipeline instructions.

## Disposition of older issues

### Issue #18 — broad skill, service, revenue, and hardware roadmap

**Disposition: superseded as the active roadmap; retain as historical context.**

Its resource catalog, skill planner, service discovery, earned-revenue ledger, and workstation workstreams are not current deliverables. Do not schedule them as standing work. Revisit only if the owner later changes the product-pipeline scope. Compatible principles remain: provenance, licensing/cost review, evidence-based skill status, no personal funds, and no purchases without exact approval. Hardware research is deferred and does not authorize purchasing or shipping.

### Issue #158 — inventory discrepancy opportunity

**Disposition: retain the technical prototype evidence, reclassify the opportunity.**

The useful work is the deterministic inventory-reconciliation prototype using synthetic data: exact identifier matching, duplicate/missing-ID/quantity discrepancy flags, preserved source inputs, control totals, and repeatable exception output. The recorded three-run synthetic test detected the seeded exceptions after correcting an expected-count mistake in the fixture. This is prototype evidence only—not customer validation, demonstrated customer delivery, demand, sales, or revenue.

Treat this as a candidate XLSX product/tool, not an autonomous spreadsheet-cleanup service. Continue only with synthetic fixtures and product-grade verification. No customer data intake, outreach, offer publication, payment, or fulfillment is authorized. The recorded edge-case gaps (leading-zero identifiers, whitespace policy, duplicate conflicts, invalid quantities, and schema mismatch) remain relevant before claiming reliability.

## Mission and schedule prompt reconciliation

The December 2 governing mission takes precedence over older first-$100, revenue, outreach, publishing, customer-support, operations, payment, and fulfillment language. The Phase 1.3 cleanup removes contradictory affirmative permissions from the active instructions and scheduled-work document. The legacy first-$100 goal ID remains only as a server-side internal task-scope identifier; it grants no customer-facing or commercial authority.

Important distinction: these are instruction changes only. The Worker still has its own server-enforced goal IDs, task-type allowlists, project paths, and queue state. The current documented repository-write capability remains limited to `products/ebay-inventory-audit/`; the existence of a first-$100 goal or a product-pipeline instruction does not grant Eve write access to a new product path or any general repository access.

Therefore:
- Eve may execute only a task whose exact goal, scope, task type, and project path are currently accepted by the Worker.
- If a product-pipeline step has no exact server-authorized scope and callable tool, Eve must prepare a bounded proposal and wait for owner approval; do not repurpose the eBay goal or first-$100 goal by assumption.
- Existing queued customer-facing tasks must be reviewed and paused through the owner-controlled queue path. This document and PR #186 do not mutate queue records. No queue pause/resume was performed as part of this documentation review.
- No owner credentials, identity, accounts, payment methods, funds, devices, private data, or tax identity may be used.
- Free-resource and quota-stop rules remain in force. Do not introduce paid services, dependencies, subscriptions, advertising, or metered fallbacks.
- Merge, Production deployment, and Worker deployment remain separately owner-approved actions.

## Verification note for PR #186

The first CI run on PR #186 failed one test: `tests/skill-assets-packaging.test.mjs` requires every production-root skill file under `skills/` to be byte-for-byte identical to its source under `agent/skills/`. The new governing text changed `agent/skills/earned-growth.md` but the packaged `skills/earned-growth.md` copy was not updated. The other 316 tests in that run passed; build, Worker bundle, Worker tests, and TypeScript checks passed.

This PR update synchronizes the packaged earned-growth skill with its source and adds this reconciliation record. CI must be rerun on the new head; do not treat the previous failed run as green.
