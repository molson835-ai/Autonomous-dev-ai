# Phase 3A — Product package metadata storage and owner delivery design

**Status (2026-12-13):** Approved design, with Phase 3B schema validation (PR #192) and Phase 3C metadata storage/owner API (PR #193) implemented in the inspected source baseline. The dedicated XLSX generator, independent verifier, and owner-authenticated regeneration/download route are also implemented in source. The Eve-facing package-creation tool and Owner Console package-review UI are not present in the inspected mainline baseline; implementation is in open PRs #229 and #230, respectively, and is not merged or deployed. This document does not establish live Production/Worker deployment.
**Parent contract:** [Phase 3 product package schema](phase-3-product-package-schema.md)
**Decision:** Add a dedicated, bounded JSON metadata record to the existing MemoryStore Durable Object. Treat it as a third artifact type, sharing—not expanding—the current artifact count and byte budgets. Generate XLSX/PDF outputs on an explicit owner request and stream them to the owner; never persist their binary contents.

## 1. Repository facts this design relies on

The current source implementation has:
- One Cloudflare SQLite Durable Object, `MemoryStore`, with `artifacts` (HTML), `csv_artifacts` (CSV), and `product_packages` (bounded package JSON metadata) tables.
- A combined cap of 20 total records, 1 MiB aggregate content, and 64 KiB maximum UTF-8 content per record across all three tables.
- UUID idempotency keys and SHA-256 integrity checks for artifact/package records, internal Worker routes, and owner-authenticated list/read/delete routes.
- Agent-side `create_artifact` and `create_csv_artifact` tools gated by `canUseWriteTools`; the Worker independently validates each format. There is not yet an Eve-facing product-package creation tool.
- Owner artifact routes are proxied through the owner-authenticated console. Package metadata owner API routes exist, but the Owner Console does not yet render package list/detail review.

Relevant existing contracts: `docs/artifact-creation.md`, `docs/csv-artifact-creation.md`, and `docs/phase-4h-durable-artifact-storage.md`. The package schema in `docs/phase-3-product-package-schema.md` is a logical manifest contract. Generic package JSON persistence is implemented in the Worker, and a specific XLSX inventory generator plus owner-authenticated XLSX regeneration/download route exist in source. PDF generation, an agent-facing package-create tool, and the Owner Console package-review interface are not implemented.

## 2. Metadata persistence decision

Add a dedicated SQLite table; do not encode JSON inside HTML or CSV, and do not reuse either format's validator.

Proposed table:

```sql
CREATE TABLE IF NOT EXISTS product_packages (
  id TEXT PRIMARY KEY,                    -- package_id UUID
  product_id TEXT NOT NULL,                -- stable across package revisions
  revision INTEGER NOT NULL CHECK (revision >= 1),
  schema_version TEXT NOT NULL CHECK (schema_version = 'eve.product-package/v1'),
  content TEXT NOT NULL,                   -- canonical validated JSON, UTF-8
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 65536),
  created_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  UNIQUE(product_id, revision)
);
CREATE INDEX IF NOT EXISTS product_packages_created
  ON product_packages(created_at DESC);
CREATE INDEX IF NOT EXISTS product_packages_product_revision
  ON product_packages(product_id, revision DESC);
```

The table stores metadata and deterministic generator specifications only. It never stores generated XLSX/PDF bytes, ZIP files, uploaded source files, or arbitrary blobs.

### Shared storage limits

A package metadata record counts as one stored artifact. All three tables—HTML, CSV, and product packages—must share the existing limits:

- Maximum 20 total records.
- Maximum 1 MiB total stored content bytes.
- Maximum 64 KiB UTF-8 content per individual record.
- Existing HTML and CSV per-format limits remain unchanged.
- No new storage service, bucket, Durable Object, dependency, secret, or increased quota.

Every create path must calculate the combined count and byte total across all three tables before inserting. A failed quota check must not partially insert a record. Deleting a package is owner-only and frees its record and bytes under the same shared limits.

### Validation and integrity

- Validate the complete package against a strict runtime schema matching `eve.product-package/v1`; reject unknown keys, invalid enums, invalid UUIDs/timestamps/URLs, invalid numeric ranges, and inconsistent nested status fields.
- Apply explicit bounds before serialization: at most 64 KiB canonical UTF-8 JSON, bounded evidence/check/list counts, and bounded string lengths. The validator must reject oversized nested structures rather than truncate them.
- Normalize into a fixed schema-defined property order and serialize deterministically. Hash the exact UTF-8 bytes stored in SQLite with SHA-256; verify the hash on every agent and owner read.
- Reject non-finite numbers and unsafe numeric coercions. Preserve currency as decimal strings, never binary floating-point values.
- A repeated idempotency key with identical canonical bytes returns the original record. Reuse with different bytes returns HTTP 409. The package ID is stable for that snapshot.
- Package snapshots are immutable. A new revision uses the same `product_id`, the next revision number, a new `package_id`, and a new idempotency key. Do not overwrite history in place.
- The readiness status is recomputed by trusted validation logic. The model cannot directly set `ready_for_owner_review` if required evidence, generated output, policy checks, verification, or cost requirements are missing.

## 3. Routes and authorization

Reuse the existing MemoryStore instance, shared-secret internal Worker transport, and owner-authenticated Vercel-to-Worker proxy. No new credential or authentication mode is proposed.

| Route | Purpose | Authorization |
|---|---|---|
| `POST /v1/product-packages` | Create an immutable validated package snapshot | Existing internal Worker credential; caller tool must also be gated by `canUseWriteTools` |
| `GET /v1/product-packages/:uuid` | Agent read-back with SHA-256 verification | Existing internal Worker credential |
| `GET /v1/owner/product-packages` | List bounded package metadata, newest revision first | Existing verified GitHub-owner route |
| `GET /v1/owner/product-packages/:uuid` | Owner read-back with SHA-256 verification | Existing verified GitHub-owner route |
| `POST /v1/owner/product-packages/:uuid/delete` | Explicit deletion of one exact snapshot | Existing verified GitHub-owner route |

The list response must omit full JSON content and return only bounded metadata (IDs, product ID, revision, status, schema version, timestamps, byte count, and digest). Detail reads return the validated manifest. All responses use `no-store`. Do not create public artifact URLs.

Agent package creation must remain unavailable in anonymous/read-only sessions. Package storage is not permission to run a generator, change a package to ready, publish a listing, contact customers, sell, accept payment, or fulfill an order.

## 4. Owner-requested generated-file delivery

The stored package specification is the reproducible source of truth. Generated XLSX/PDF bytes are created only after an explicit owner action in the authenticated Owner Console.

Proposed flow:

1. Owner selects a specific package snapshot and requests its output.
2. The Vercel server verifies the owner session and package ID, then reads the integrity-checked manifest from the existing Worker.
3. A registered generator for the exact `generator_id` and `generator_version` validates the specification again and generates the file in memory.
4. A separate deterministic verifier reopens/inspects the generated file and checks the format-specific acceptance rules.
5. Compute SHA-256 over the exact output bytes. Create a new immutable package snapshot for the same `product_id` with the next revision, actual filename/media type/hash, generation status, and verification result. Derive readiness from the full snapshot.
6. Stream the generated file directly to the authenticated owner response with an allowlisted media type, sanitized filename, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`. Do not persist the binary or expose a public URL.
7. The owner can later request regeneration from the saved specification. The new bytes must pass verification and produce the expected recorded digest; a mismatch blocks delivery and marks the new snapshot failed.

A generation failure must not return a partial file or claim success. Record a bounded failure result without leaking secrets or internal stack traces. Generation is never triggered by package creation, background schedules, anonymous chat, or an agent-only read.

### Generator constraints

- Only registered, version-pinned generators are callable; no model-supplied code, shell, dynamic imports, or arbitrary package installation.
- The first generator is the XLSX inventory discrepancy checker using synthetic fixtures.
- XLSX must contain no macros, external workbook links, embedded scripts, hidden network behavior, or remote assets.
- The independent verifier must reopen the finished workbook and inspect expected sheets, headers, formulas, computed values, and prohibited features. It must not simply trust the generator's in-memory object.
- PDF generators remain out of scope until deterministic rendering and independent answer/content verification exist.
- If a generated output is too large for a bounded owner response, stop and propose a separately reviewed delivery design; do not silently add binary storage or external object storage.

Implemented source path today: the owner-authenticated `POST /api/owner/product-packages/:id/download` route reads the exact stored manifest through the owner Worker API, regenerates only the registered `xlsx-inventory-checker@1.0.0`, reopens/verifies the workbook, compares its SHA-256 with the manifest, and streams it with no-store and nosniff headers. Tests cover the download helper. The route does not create a new package revision or persist binary bytes. The application still lacks an Eve-facing package-create tool and Owner Console package list/detail UI, so this is not an end-to-end workflow. PDF is unsupported.

## 5. Atomicity, idempotency, and failure handling

- Enforce the combined quota check and insert within a serialized Durable Object operation so concurrent HTML, CSV, and package writes cannot exceed the shared cap.
- Enforce uniqueness for `package_id`, `product_id + revision`, and `idempotency_key` at the database layer.
- Package creation retries return the same snapshot only when the canonical content digest matches exactly; otherwise return 409.
- Revision creation must be idempotent for a generation request. Repeating the same request must not create duplicate revisions or trigger a second logical delivery. A request ID must be bound to package ID, revision, generator version, and resulting digest.
- If generation succeeds but metadata persistence fails, do not deliver the file as a completed package. Return a retry-safe error and ensure the next attempt cannot silently create a divergent revision.
- If metadata persists but the HTTP stream is interrupted, the owner may retry the same generation request; return the same recorded result only after regenerating and verifying matching bytes.
- Integrity mismatch, unsupported schema version, unknown generator version, quota exhaustion, missing owner authorization, or failed verification all fail closed.

## 6. Required tests before implementation can be considered complete

### Worker metadata tests
- Valid complete v1 manifest persists and round-trips byte-for-byte after canonicalization.
- Missing required fields, unknown keys/enums, invalid timestamps/URLs/UUIDs, malformed hashes, inconsistent statuses, and oversized nested fields are rejected.
- Hash is verified on both agent and owner reads; tampering fails closed.
- Same idempotency key and same canonical bytes returns the original record; different bytes returns 409.
- Revisions are unique and immutable; duplicate generation request IDs do not create duplicate revisions.
- Combined 20-record and 1 MiB limits include HTML, CSV, and package records in every insertion order and under concurrent writes.
- Deleting a package requires verified owner auth and frees only the selected snapshot's quota.
- Anonymous/read-only access cannot create or delete package records.

### Generator and delivery tests
- Only a registered generator/version accepts a validated specification.
- Owner authorization is checked before any generation work begins.
- No output bytes are persisted in Durable Object storage.
- Independent XLSX verification reopens generated bytes and rejects macros, external links, wrong sheets/headers, formula/result mismatches, and corrupt workbooks.
- Download response has the correct media type, safe filename, no-store headers, and no public URL.
- Failed generation/verification never produces a successful download or ready package status.
- A retry with the same request ID cannot create a second revision or a different result.

## 7. Delivery and approval boundaries

This document proposes the smallest design that reuses current infrastructure and keeps existing storage limits unchanged. It is documentation only.

Implementation status and remaining steps:
1. Strict package schema validator and fixture tests — implemented in PR #192.
2. Durable Object metadata table/routes and shared quota/idempotency tests — implemented in PR #193.
3. XLSX generator and independent verifier using synthetic fixtures — implemented in source and tested.
4. Owner-authenticated XLSX regeneration/download route — implemented in source with helper tests.
5. Eve-facing package-create/read-back tool — not implemented.
6. Owner Console package list/detail review UI — not implemented.
7. End-to-end integration test covering agent package creation through owner review/download — not yet demonstrated.

Each step requires its own PR and CI review. Worker and Vercel deployment remain separate owner-approved actions. No marketplace publication, customer contact, sales, payments, fulfillment, paid services, external storage, or autonomous merge/deployment is authorized.
