# Phase 3 — Product package schema and delivery contract

**Status:** Design specification; implementation not authorized by this document.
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

The example is a shape contract, not a claim that these fields or generators are implemented. Runtime validation must reject malformed values, unknown enum values, invalid URLs/timestamps/UUIDs, negative resource counts, and inconsistent status combinations. Do not use floating-point numbers for currency; preserve decimal strings and ISO currency codes.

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
- A product may only use a format supported by a registered, tested generator. Current XLSX and PDF generators are not implemented; schema support for those formats does not imply runtime capability.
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
- For spreadsheets, future checks must reopen the generated workbook and inspect expected sheets, headers, formulas, computed values, and forbidden features.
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
- Generate a requested output deterministically through a future owner-initiated download path. Recompute and verify its checksum before delivery.
- The existing artifact system is currently validated standalone HTML only (64 KiB per source artifact, 20 artifacts, 1 MiB aggregate) and CSV has its own bounded tool. Neither currently provides generic JSON storage, XLSX/PDF generation, or multi-file ZIP delivery.
- Therefore, this decision does **not** authorize storing arbitrary JSON in the HTML store, increasing existing limits, or claiming that a complete multi-file package can already be downloaded.
- Before implementation, a follow-up technical design must specify a safe representation for the manifest/specification within existing supported storage or propose a minimal additive metadata record in the existing Durable Object. It must preserve owner-only access, existing write gates, request/storage bounds, idempotency, and integrity checks. No new external storage service.
- Owner delivery should initially be one generated file per explicit download request, with the manifest/report available as an owner-readable companion. A ZIP bundle is deferred until separately designed and tested.

## 6. Initial product sequence

1. XLSX inventory discrepancy checker, using synthetic fixtures first. The owner provides real inventory data only for owner-side review; no customer data or customer validation is assumed.
2. PDF puzzles/activity books only after an independent solver and answer-key verification path exists.
3. PDF planners/worksheets after deterministic rendering and page/content validation.
4. Existing HTML tools remain supported.

## 7. Acceptance criteria for the schema implementation

- Runtime schema validator accepts a complete valid fixture and rejects missing required sections, invalid enum/status combinations, malformed URLs/timestamps/UUIDs, and inconsistent hashes.
- Readiness is derived deterministically from validation and verification results.
- Round-trip serialization preserves canonical values without lossy currency or timestamp conversions.
- Tests prove unknown compliance checks cannot yield ready status, failed independent verification blocks readiness, and unsupported formats cannot be marked generated.
- Cost fields never fabricate Neurons usage and paid cost cannot be nonzero without a separately approved design change.
- Documentation and capability inventory distinguish schema support from live generator/storage/download capability.
- No changes to authentication, authorization, runtime permissions, CI/deployment configuration, protected-branch controls, or financial boundaries in the schema PR.

## 8. Explicit non-goals

This phase does not implement XLSX/PDF generators, binary storage, ZIP packaging, marketplace integrations, listing publication, customer contact, sales, payment handling, fulfillment, paid services, Worker deployment, Production deployment, or autonomous merges. Those require separate designs, tests, and owner approvals.
