# Phase 3 — Product package schema and delivery contract

**Status (2026-12-13):** The v1 runtime validator and Durable Object metadata storage/owner API are implemented in source and covered by tests (PRs #192 and #193). The XLSX inventory generator, independent verifier, and owner-authenticated XLSX regeneration/download route are also implemented in source. The Eve-facing package-creation tool and Owner Console package-review UI are not present in the inspected mainline baseline; implementation is in open PRs #229 and #230, respectively, and is not merged or deployed. Production deployment and end-to-end live operation are not verified by this document. This remains the governing schema and safety contract; it does not itself grant runtime permissions.
**Schema version:** `eve.product-package/v1`
**Architecture decision:** Option A — persist bounded, deterministic generator specifications and package metadata; generate finished downloadable files on an explicit owner request. Do not persist finished XLSX/PDF binaries as the package's source of truth.

## 1. Purpose and boundary

A completed Eve product is a reproducible, independently checked deliverable, not merely a research response or a generated file. The package binds opportunity evidence, a deterministic product specification, owner-facing listing drafts, platform checks, verification results, and actual resource costs.

The owner reviews the package and decides whether to publish. Eve does not publish, contact customers, sell, accept payments, or fulfill orders. This design grants no new runtime permissions and does not authorize a Worker deployment, Production deployment, marketplace integration, or customer-facing action.

## 2. Canonical package shape

The canonical logical object is:

```json
{
  "schema": "eve.product-package/v1",
  "package_id": "UUID",
  "created_at": "ISO-8601 UTC timestamp",
  "status": "draft | ready_for_owner_review | blocked",
  "opportunity": {
    "niche": "string",
    "intended_user": "string",
    "problem_statement": "string",
    "feasibility_summary": "string",
    "unknowns": ["string"]
  },
  "evidence": [
    {
      "evidence_id": "string",
      "url": "https://...",
      "retrieved_at": "ISO-8601 UTC timestamp",
      "claim": "string",
      "claim_type": "observed_fact | source_claim | hypothesis",
      "confidence": "high | medium | low",
      "limitations": ["string"]
    }
  ],
  "product": {
    "product_id": "UUID",
    "format": "xlsx | pdf | html | csv",
    "generator_id": "string",
    "generator_version": "string",
    "specification": {},
    "output": {
      "filename": "string",
      "media_type": "string",
      "sha256": "hex string",
      "generation_status": "not_generated | generated | failed"
    }
  },
  "listing_draft": {
    "target_marketplace": "string | undecided",
    "title": "string",
    "description": "string",
    "tags": ["string"],
    "suggested_price": {
      "amount": "decimal string",
      "currency": "ISO-4217 code",
      "rationale": "string",
      "status": "hypothesis_only"
    },
    "usage_instructions": ["string"],
    "limitations": ["string"]
  },
  "platform_compliance": {
    "platform": "string | undecided",
    "checked_at": "ISO-8601 UTC timestamp | null",
    "policy_sources": [
      {
        "url": "https://...",
        "retrieved_at": "ISO-8601 UTC timestamp",
        "relevant_rule": "string"
      }
    ],
    "checks": [
      {
        "requirement": "string",
        "result": "pass | fail | unknown",
        "evidence": "string"
      }
    ],
    "overall": "pass | fail | unknown"
  },
  "verification": {
    "status": "not_run | passed | failed",
    "method": "string",
    "independent_checker": "string",
    "checker_version": "string",
    "checks": [
      {
        "name": "string",
        "result": "pass | fail",
        "details": "string"
      }
    ],
    "limitations": ["string"]
  },
  "cost": {
    "recorded_at": "ISO-8601 UTC timestamp",
    "neurons_before": "integer | null",
    "neurons_after": "integer | null",
    "neurons_used": "integer | null",
    "other_free_quota_usage": [
      {
        "resource": "string",
        "amount": "string",
        "unit": "string"
      }
    ],
    "paid_cost": "0",
    "notes": ["string"]
  }
}
```

The example is the canonical shape contract. The v1 runtime validator is implemented in `agent/lib/product-package-policy.mjs` and tested in `tests/product-package-policy.test.mjs`. It rejects malformed values, unknown enum values, invalid URLs/timestamps/UUIDs, negative resource counts, and inconsistent status combinations. Do not use floating-point numbers for currency; preserve decimal strings and ISO currency codes. Schema validation does not imply that an agent-facing tool currently creates packages.

## 3. Required semantics

### Opportunity and evidence
- Every factual market/opportunity claim must map to one or more evidence IDs.
- Preserve exact source URL and retrieval timestamp. Do not invent publication dates.
- Distinguish observed facts, claims made by a source, and Eve's hypotheses.
- Confidence describes support for the specific claim, not certainty that a market will buy.
- Explicitly record missing evidence, contradictory evidence, and unanswered questions.
- Search results, competitor listings, synthetic tests, and traffic estimates alone do not establish demand, sales, or revenue.

### Product specification and output
- The specification must be sufficient for a deterministic generator to reproduce the product.
- Record generator ID/version and all inputs that materially affect output.
- Output checksum is SHA-256 of the exact downloaded bytes; it is absent until a real output exists.
- A product may only use a format supported by a registered, tested generator. The registered `xlsx-inventory-checker@1.0.0` generator is implemented in `agent/lib/inventory-workbook-generator.mjs` and independently verifies its serialized workbook. No PDF generator is registered or implemented. Schema format enums do not imply generator support.
- Synthetic/example data must be clearly labelled inside the product and package.
- No macros, executable workbook content, external workbook links, remote assets, hidden data collection, or network-dependent product behavior.

### Listing draft and price
- Listing text is a draft for owner review and must accurately describe tested behavior and limitations.
- Suggested price is a hypothesis with rationale, not a verified market price or revenue forecast.
- Do not claim customer validation, demand, sales, earnings, or marketplace acceptance without direct evidence.
- The package includes owner posting steps only when platform-specific facts have been verified from current official policy sources. Do not invent listing URLs or represent a draft as published.

### Platform compliance
- Each check must be pass, fail, or unknown. Unknown is not pass.
- Cite official platform policy URLs and retrieval dates for requirements that can change.
- Overall compliance is fail if any required check fails; unknown if no check fails but at least one required check is unknown; pass only when all applicable required checks pass.
- Compliance pass means only that the documented checklist passed; it is not platform approval or a guarantee of acceptance.

### Independent verification
- Verification must be performed by a deterministic checker separate from the generator's generation logic.
- Include exact checks, results, checker identity/version, and limitations.
- A model's self-assessment or a successful generation call is not independent verification.
- For the implemented XLSX inventory checker, `agent/lib/inventory-workbook-generator.mjs` reopens generated bytes and checks expected sheets, headers, formulas, computed values, and prohibited features. This verifier covers that specific generator, not arbitrary spreadsheets.
- For puzzle/activity PDFs, future checks must use an independent solver or answer-key checker, not the generator's own answer data.
- Failed or incomplete verification blocks owner-ready status.

### Cost and free-only policy
- Record actual Neurons before/after/used when trustworthy readings exist; otherwise use null and explain why.
- Record other quota usage only when measured. Do not invent estimates as actual usage.
- Paid cost must remain zero. Any paid dependency, API, plan, or usage requires separate explicit owner approval before use.
- Stop work when free quotas or safety budgets are exhausted; never silently switch to paid resources.

## 4. Status and readiness rules

- `draft`: package is being assembled; fields may be incomplete.
- `blocked`: a required generator, evidence, policy check, verification, or cost record is missing/failed, or a safety boundary prevents completion.
- `ready_for_owner_review`: every required section is present; at least one evidence item supports each material opportunity claim; product output exists and checksum verifies; platform checklist has no fail/unknown required checks; independent verification passed; cost is recorded (measured or explicitly unavailable); and the package contains no unsupported commercial claims.

A status transition must be deterministic and validated, not chosen solely by the language model. No package status authorizes publication or commercial activity.

## 5. Option A storage and delivery contract

- Keep the generator specification and package manifest as the reproducible source of truth; do not use finished XLSX/PDF binaries as persistent source artifacts.
- The Worker now persists bounded package JSON metadata in a dedicated `product_packages` table, sharing the existing 20-record / 1 MiB / 64 KiB limits with HTML and CSV. Internal create/read and owner-authenticated list/detail/delete routes are implemented in `memory/worker/src/index.ts` and covered by `memory/worker/test/product-package-store.test.ts`.
- The owner-authenticated XLSX download route exists at `apps/web/app/api/owner/product-packages/[id]/download/route.ts`. It reads one stored package, regenerates the registered XLSX output, independently verifies it, compares the exact SHA-256, and streams the file to the owner. It does not persist workbook binaries.
- There is not yet an Eve-facing package-creation tool to call the Worker create route, nor an Owner Console package list/detail review interface. The API and download route therefore do not constitute an end-to-end package workflow.
- No PDF generator or multi-file ZIP delivery exists. Do not claim PDF or ZIP support.

## 6. Initial product sequence

1. XLSX inventory discrepancy checker, using synthetic fixtures first. The owner provides real inventory data only for owner-side review; no customer data or customer validation is assumed.
2. PDF puzzles/activity books only after an independent solver and answer-key verification path exists.
3. PDF planners/worksheets after deterministic rendering and page/content validation.
4. Existing HTML tools remain supported.

## 7. Implementation status and remaining acceptance work

Implemented and covered by source tests:
- Runtime schema validator accepts a complete valid fixture and rejects missing required sections, invalid enum/status combinations, malformed URLs/timestamps/UUIDs, and inconsistent hashes.
- Readiness is derived deterministically from validation and verification results.
- Canonical package metadata is stored with SHA-256 integrity and idempotency checks; Worker tests cover owner access and shared quotas.
- The XLSX generator reopens and independently verifies generated workbook bytes; the owner download helper blocks digest mismatches and unsupported generator versions.

Still required for a complete product-delivery workflow:
- Add a gated Eve-facing tool that creates a package through the existing Worker route and reads the exact record back to verify its digest.
- Add Owner Console package list/detail review and connect the existing authenticated XLSX download route.
- Prove the full agent-to-Worker-to-owner workflow with synthetic fixtures in CI or a controlled non-Production integration test.
- Keep live Production/Worker verification separate; no deployment is authorized by this specification.

The existing constraints remain: no changes to authentication, authorization policy, runtime permissions, CI/deployment configuration, protected-branch controls, or financial boundaries as part of ordinary package integration.

## 8. Explicit non-goals

This phase does not authorize PDF generation, binary persistence, ZIP packaging, marketplace integrations, listing publication, customer contact, sales, payment handling, fulfillment, paid services, Worker deployment, Production deployment, or autonomous merges. XLSX generation and owner-authenticated regeneration/download exist in source; end-to-end agent package creation and Owner Console review remain unimplemented. Those require separate designs, tests, and owner approvals.
