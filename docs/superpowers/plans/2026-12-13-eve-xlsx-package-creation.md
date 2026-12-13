# Eve XLSX package creation implementation plan

> **For agentic workers:** Use the approved inline implementation workflow. Steps use checkbox syntax for tracking.

**Goal:** Add a task-scoped Eve tool that generates, validates, persists, and reads back one verified XLSX product-package manifest.

**Architecture:** Reuse the registered XLSX generator, `validateProductPackage`, the existing Worker package create/read endpoints, and the exact digital-product task predicate. Persist metadata only; owner download regenerates the workbook from its specification.

**Tech Stack:** TypeScript, Node.js ESM, Zod, ExcelJS 4.4.0, Cloudflare Durable Object Worker.

**Spec:** `docs/superpowers/specs/2026-12-13-eve-xlsx-package-creation-design.md`

## Global Constraints

- Support only `xlsx-inventory-checker@1.0.0`.
- Require a running task with goal `eve-digital-product-pipeline`, scope `eve_digital_product_pipeline`, task type in the existing allowlist, `mission_authorized=false`, and approved scope exactly `products/digital-products/`.
- Preserve `canUseWriteTools`; anonymous/read-only sessions must not receive the deferred tool.
- Persist only canonical package metadata; never store XLSX bytes.
- Use the existing Worker endpoints and existing 20-record / 1 MiB / 64 KiB limits.
- Derive output SHA-256 from exact workbook bytes and verify Worker read-back SHA-256 and canonical JSON.
- Set Neurons readings to null when unavailable, paid cost to `"0"`, and never invent quota usage.
- No new dependency, secret, service, permission, Worker route, deployment, merge, customer action, or paid resource.

## Review Focus

- Unsupported format or generator version must be rejected before generation or storage.
- A generation result with missing/incorrect worksheet verification or a mismatched output digest must never be persisted.
- Caller-supplied paid cost or Neurons estimates must be overwritten, not trusted.
- A Worker create response with an unexpected ID/digest or a corrupt read-back must fail closed.
- Missing, stale, wrong-goal, or wrong-scope task must stop before any package write.

---

### Task 1: Create and verify XLSX product-package metadata

**Files:**
- Create: `agent/lib/product-package-creation.mjs`
- Create: `agent/tools/create_product_package.ts`
- Test: `tests/product-package-creation.test.mjs`

**Interfaces:**
- Consumes: `createInventoryWorkbook(spec)`, `validateProductPackage(value, { generators: PRODUCT_GENERATOR_REGISTRY })`, `memoryRequest(path, init)`, and `isAuthorizedDigitalProductTask(task)`.
- Produces: `createAndVerifyXlsxProductPackage({ package, idempotencyKey, request, generate? })`, returning `{ ok, package, metadata, readiness, generation, persistence }` or a bounded `{ ok:false, error }`.

- [x] **Step 1: Write acceptance tests first.** The test suite covers successful generation/persistence/read-back, unsupported formats, invalid metadata, read-back digest mismatch, and failed independent verification.
- [x] **Step 2: Verify RED.** GitHub Actions full-suite run failed because `agent/lib/product-package-creation.mjs` did not yet exist; this was the expected missing-implementation failure.
- [x] **Step 3: Implement the deterministic helper.** Generate and verify XLSX bytes; derive output and verification metadata; force unmeasured Neurons to null and paid cost to zero; validate; POST the manifest; GET exact read-back; compare canonical JSON and SHA-256.
- [x] **Step 3a: Tighten readiness policy.** Require the listing marketplace and compliance marketplace to be selected and match, and require at least one policy source before a package can be marked ready for owner review.
- [x] **Step 4: Implement the deferred Eve tool.** Gate with `canUseWriteTools`, fetch exact task UUID, require `isAuthorizedDigitalProductTask`, and invoke the helper.
- [ ] **Step 5: Run focused and full verification.** Run `npm test`, `npm run build`, and `npm run typecheck` through CI; expected: all pass.
- [ ] **Step 6: Review PR diff and preserve the no-deploy/no-merge boundary.**

## Completion criteria

- One authorized digital-product task can create a valid XLSX package manifest.
- The independent XLSX verifier and output SHA-256 pass before persistence.
- Worker create/read-back metadata and canonical content match exactly.
- Unsupported or failed cases produce bounded errors and no success result.
- Full CI passes.
- No Worker or Production deployment is performed.
