import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createAndVerifyXlsxProductPackage,
} from "../agent/lib/product-package-creation.mjs";
import { validateProductPackage } from "../agent/lib/product-package-policy.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "../agent/lib/product-generator-registry.mjs";
import { createInventoryWorkbook } from "../agent/lib/inventory-workbook-generator.mjs";

const packageDraft = (overrides = {}) => ({
  schema: "eve.product-package/v1",
  package_id: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  created_at: "2026-12-13T12:00:00Z",
  status: "draft",
  opportunity: {
    niche: "Small inventory sellers",
    intended_user: "Independent sellers",
    problem_statement: "Compare expected and counted stock.",
    feasibility_summary: "A deterministic workbook can flag quantity differences.",
    unknowns: ["Actual customer demand is unverified."],
  },
  evidence: [{
    evidence_id: "official-doc-1",
    url: "https://example.com/research",
    retrieved_at: "2026-12-13T12:01:00Z",
    claim: "The source describes inventory reconciliation workflows.",
    claim_type: "source_claim",
    confidence: "medium",
    limitations: ["This does not establish market demand."],
  }],
  product: {
    product_id: "a4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
    format: "xlsx",
    generator_id: "xlsx-inventory-checker",
    generator_version: "1.0.0",
    specification: {
      title: "Synthetic inventory test",
      expectedRecords: [{ sku: "00123", expected_qty: 5, expected_cost: 2.5 }],
      countedRecords: [{ item_code: "00123", on_hand: 3, unit_cost: 2.75 }],
      expectedIdentifierField: "sku",
      countedIdentifierField: "item_code",
      comparisons: [
        { name: "quantity", expectedField: "expected_qty", countedField: "on_hand", kind: "quantity" },
        { name: "unit cost", expectedField: "expected_cost", countedField: "unit_cost", kind: "cost" },
      ],
    },
    output: {
      filename: "not-generated.xlsx",
      media_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sha256: null,
      generation_status: "not_generated",
    },
  },
  listing_draft: {
    target_marketplace: "undecided",
    title: "Inventory Discrepancy Checker",
    description: "A spreadsheet template for comparing expected and counted quantities.",
    tags: ["inventory", "spreadsheet"],
    suggested_price: { amount: "4.99", currency: "USD", rationale: "Untested price hypothesis.", status: "hypothesis_only" },
    usage_instructions: ["Enter SKU and quantity values."],
    limitations: ["Synthetic data only; validate with your own workflow."],
  },
  platform_compliance: {
    platform: "etsy",
    checked_at: "2026-12-13T12:02:00Z",
    policy_sources: [{
      url: "https://help.etsy.com/hc/en-us/articles/115015672808",
      retrieved_at: "2026-12-13T12:02:00Z",
      relevant_rule: "Official policy page checked for relevant restrictions.",
    }],
    checks: [{ requirement: "No prohibited content", result: "pass", evidence: "Reviewed against the cited source." }],
    overall: "pass",
  },
  verification: {
    status: "not_run",
    method: "Not run yet.",
    independent_checker: "none",
    checker_version: "0",
    checks: [],
    limitations: [],
  },
  cost: {
    recorded_at: "2026-12-13T12:03:00Z",
    neurons_before: 999,
    neurons_after: 1000,
    neurons_used: 1,
    other_free_quota_usage: [{ resource: "unknown", amount: "1", unit: "request" }],
    paid_cost: "99",
    notes: ["Untrusted draft cost values must not be retained."],
  },
  ...overrides,
});

function packageStoreRequest() {
  const records = new Map();
  const calls = [];
  const request = async (path, init = {}) => {
    calls.push({ path, method: init.method ?? "GET", body: init.body });
    if (path === "v1/product-packages" && init.method === "POST") {
      const { package: value, idempotency_key: key } = init.body;
      const validated = validateProductPackage(value, { generators: PRODUCT_GENERATOR_REGISTRY });
      assert.equal(validated.valid, true, validated.errors?.join("\n"));
      const sha256 = createHash("sha256").update(validated.canonicalJson).digest("hex");
      const record = { package: validated.package, metadata: { id: value.package_id, sha256 } };
      records.set(value.package_id, { ...record, key });
      return { stored: true, duplicate: false, package: { id: value.package_id, sha256 } };
    }
    const id = decodeURIComponent(path.slice("v1/product-packages/".length));
    const record = records.get(id);
    if (!record) throw new Error("not found");
    return record;
  };
  return { request, calls, records };
}

test("generates, validates, stores, and reads back a verified XLSX package", async () => {
  const store = packageStoreRequest();
  const idempotencyKey = "b4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a";
  const result = await createAndVerifyXlsxProductPackage({
    package: packageDraft(),
    idempotencyKey,
    request: store.request,
    generate: createInventoryWorkbook,
  });

  assert.equal(result.ok, true);
  assert.equal(result.package.status, "ready_for_owner_review");
  assert.equal(result.package.product.output.generation_status, "generated");
  assert.equal(result.package.product.output.filename, "inventory-discrepancy-report.xlsx");
  assert.match(result.package.product.output.sha256, /^[a-f0-9]{64}$/);
  assert.equal(result.package.verification.status, "passed");
  assert.equal(result.package.verification.independent_checker, "xlsx-independent-checker");
  assert.equal(result.package.cost.neurons_before, null);
  assert.equal(result.package.cost.neurons_after, null);
  assert.equal(result.package.cost.neurons_used, null);
  assert.deepEqual(result.package.cost.other_free_quota_usage, []);
  assert.equal(result.package.cost.paid_cost, "0");
  assert.equal(result.package.cost.recorded_at, result.package.created_at);
  assert.deepEqual(result.package.cost.notes, [
    "unavailable: this package-creation tool has no trustworthy provider-side Neurons before/after meter; no actual Neurons usage is claimed.",
  ]);
  const storedManifest = validateProductPackage(result.package, { generators: PRODUCT_GENERATOR_REGISTRY });
  assert.equal(storedManifest.valid, true);
  assert.equal(result.metadata.sha256, createHash("sha256").update(storedManifest.canonicalJson).digest("hex"));
  assert.notEqual(result.metadata.sha256, result.package.product.output.sha256);
  assert.deepEqual(store.calls.map(call => [call.path, call.method]), [
    ["v1/product-packages", "POST"],
    ["v1/product-packages/" + packageDraft().package_id, "GET"],
  ]);
});

test("rejects unsupported formats before generating or writing", async () => {
  const store = packageStoreRequest();
  let generated = false;
  const value = packageDraft();
  value.product.format = "pdf";
  const result = await createAndVerifyXlsxProductPackage({
    package: value,
    idempotencyKey: "c4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
    request: store.request,
    generate: async () => { generated = true; throw new Error("must not run"); },
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "unsupported_product_generator");
  assert.equal(generated, false);
  assert.equal(store.calls.length, 0);
});

test("rejects invalid package metadata before persistence", async () => {
  const store = packageStoreRequest();
  const value = packageDraft();
  value.injected_permission = true;
  const result = await createAndVerifyXlsxProductPackage({
    package: value,
    idempotencyKey: "d4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
    request: store.request,
    generate: createInventoryWorkbook,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "invalid_product_package");
  assert.equal(store.calls.length, 0);
});

test("fails closed when the persisted package read-back digest differs", async () => {
  let calls = 0;
  const request = async (path, init = {}) => {
    calls += 1;
    if (init.method === "POST") {
      const value = init.body.package;
      const validated = validateProductPackage(value, { generators: PRODUCT_GENERATOR_REGISTRY });
      const sha256 = createHash("sha256").update(validated.canonicalJson).digest("hex");
      return { stored: true, duplicate: false, package: { id: value.package_id, sha256 } };
    }
    return {
      package: packageDraft(),
      metadata: { id: packageDraft().package_id, sha256: "0".repeat(64) },
    };
  };
  const result = await createAndVerifyXlsxProductPackage({
    package: packageDraft(),
    idempotencyKey: "e4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
    request,
    generate: createInventoryWorkbook,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "product_package_readback_integrity_mismatch");
  assert.equal(calls, 2);
});

test("does not persist when XLSX generation or independent verification fails", async () => {
  const store = packageStoreRequest();
  const result = await createAndVerifyXlsxProductPackage({
    package: packageDraft(),
    idempotencyKey: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
    request: store.request,
    generate: async () => ({ verification: { valid: false, errors: ["fixture verification failure"] } }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "xlsx_independent_verification_failed");
  assert.equal(store.calls.length, 0);
});
