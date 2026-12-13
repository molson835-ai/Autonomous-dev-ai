# Owner product-package review and private XLSX download design

**Date:** 2026-12-13  
**Status:** Owner-approved implementation scope; stacked on PR #229.

## Intent

Expose persisted product-package metadata in the existing authenticated Owner Console so the owner can inspect the opportunity, evidence, generated product specification, listing draft, marketplace compliance evidence, independent verification, cost provenance, and integrity metadata. Allow private owner download of a generated XLSX when regeneration and exact digest verification pass.

## Design

- Reuse the existing `GET /v1/owner/product-packages` and exact-ID `GET /v1/owner/product-packages/:id` Worker routes through the existing `/api/owner` same-origin proxy.
- Reuse the existing `POST /api/owner/product-packages/:id/download` route. It authenticates the configured GitHub owner, reads the exact package from the Worker, regenerates with the registered XLSX generator, independently verifies the serialized workbook, and compares the output SHA-256 before returning bytes.
- Permit private owner download for `draft` and `ready_for_owner_review` package statuses only. The existing output-generation, generator-version, independent-verification, output-size, and exact digest checks remain mandatory. `blocked`, corrupt, unsupported, and incomplete packages remain unavailable.
- The Owner Console must label draft output as a private preview and explain that it is not publication approval. Blocked/corrupt records show status and have no download action.
- The package detail view is read-only. No status mutation, package deletion, compliance approval, public URL, or marketplace action is added.
- If the package metadata endpoint is unavailable, show a bounded status message and keep other Owner Console features usable.

## Security

- The Owner Console is rendered only after the existing owner session is verified.
- Worker list/detail routes remain owner-authenticated by the HttpOnly owner cookie through the existing proxy.
- Download continues to require the configured owner login and same-origin POST.
- Package content and evidence are displayed as escaped React text; external evidence links open separately with `rel=noreferrer`.
- No public artifact links, new credentials, new Worker routes, permissions, storage, or services.
- No publication, customer contact, sales, payment, fulfillment, spending, merge, or deployment.
