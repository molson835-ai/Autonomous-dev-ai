import test from "node:test";
import assert from "node:assert/strict";
import { validateProductPackage, PRODUCT_PACKAGE_LIMITS } from "../agent/lib/product-package-policy.mjs";

const generators = {
  "xlsx-inventory-checker": [{ version: "1.0.0", formats: ["xlsx"] }],
};
const validPackage = () => ({
  schema: "eve.product-package/v1",
  package_id: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  created_at: "2026-12-02T12:00:00Z",
  status: "ready_for_owner_review",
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
    retrieved_at: "2026-12-02T12:01:00Z",
    claim: "The source describes inventory reconciliation workflows.",
    claim_type: "source_claim",
    confidence: "medium",
    limitations: ["This does not establish market demand."],
  }],
  product: {
    product_id: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6b",
    format: "xlsx",
    generator_id: "xlsx-inventory-checker",
    generator_version: "1.0.0",
    specification: { columns: ["sku", "expected", "counted"], options: { includeSummary: true }, sampleRows: 10 },
    output: {
      filename: "inventory-checker.xlsx",
      media_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sha256: "a".repeat(64),
      generation_status: "generated",
    },
  },
  listing_draft: {
    target_marketplace: "etsy",
    title: "Inventory Discrepancy Checker",
    description: "A spreadsheet template for comparing expected and counted quantities.",
    tags: ["inventory", "spreadsheet"],
    suggested_price: { amount: "4.99", currency: "USD", rationale: "Untested price hypothesis.", status: "hypothesis_only" },
    usage_instructions: ["Enter SKU and quantity values."],
    limitations: ["Synthetic data only; validate with your own workflow."],
  },
  platform_compliance: {
    platform: "etsy",
    checked_at: "2026-12-02T12:02:00Z",
    policy_sources: [{
      url: "https://help.etsy.com/hc/en-us/articles/115015672808",
      retrieved_at: "2026-12-02T12:02:00Z",
      relevant_rule: "Official policy page checked for relevant restrictions.",
    }],
    checks: [{ requirement: "No prohibited content", result: "pass", evidence: "Reviewed against the cited source." }],
    overall: "pass",
  },
  verification: {
    status: "passed",
    method: "Reopen generated workbook and inspect sheets and formulas.",
    independent_checker: "xlsx-independent-checker",
    checker_version: "1.0.0",
    checks: [{ name: "Workbook structure", result: "pass", details: "Expected sheets and headers were present." }],
    limitations: ["No real customer workbook was tested."],
  },
  cost: {
    recorded_at: "2026-12-02T12:03:00Z",
    neurons_before: 100,
    neurons_after: 112,
    neurons_used: 12,
    other_free_quota_usage: [],
    paid_cost: "0",
    notes: ["Measured from the provider quota counters."],
  },
});

test("accepts a complete package and derives ready-for-owner-review status", () => {
  const result = validateProductPackage(validPackage(), { generators });
  assert.equal(result.valid, true, result.errors?.join("\n"));
  assert.equal(result.package.status, "ready_for_owner_review");
  assert.equal(result.readiness.ready, true);
  assert.deepEqual(result.readiness.blockers, []);
  assert.equal(result.bytes, new TextEncoder().encode(result.canonicalJson).byteLength);
  assert.equal(JSON.parse(result.canonicalJson).status, "ready_for_owner_review");
});

test("canonicalizes specification object keys and round-trips deterministically", () => {
  const first = validPackage();
  first.product.specification = { z: 1, a: { y: true, b: "value" } };
  const result = validateProductPackage(first, { generators });
  assert.equal(result.valid, true, result.errors?.join("\n"));
  assert.match(result.canonicalJson, /"specification":\{"a":\{"b":"value","y":true\},"z":1\}/);
  const second = validateProductPackage(JSON.parse(result.canonicalJson), { generators });
  assert.equal(second.valid, true, second.errors?.join("\n"));
  assert.equal(second.canonicalJson, result.canonicalJson);
});

test("rejects missing required sections and unknown keys", () => {
  const missing = validPackage();
  delete missing.evidence;
  assert.equal(validateProductPackage(missing, { generators }).valid, false);
  const unknown = validPackage();
  unknown.unreviewed_permission = true;
  assert.equal(validateProductPackage(unknown, { generators }).valid, false);
  const nestedUnknown = validPackage();
  nestedUnknown.product.output.public_url = "https://example.com/file";
  assert.equal(validateProductPackage(nestedUnknown, { generators }).valid, false);
});

test("rejects invalid enums and inconsistent policy or verification status", () => {
  const badEnum = validPackage();
  badEnum.evidence[0].claim_type = "market_fact";
  assert.equal(validateProductPackage(badEnum, { generators }).valid, false);
  const badPolicy = validPackage();
  badPolicy.platform_compliance.checks[0].result = "unknown";
  assert.equal(validateProductPackage(badPolicy, { generators }).valid, false);
  const badVerification = validPackage();
  badVerification.verification.checks[0].result = "fail";
  assert.equal(validateProductPackage(badVerification, { generators }).valid, false);
});

test("rejects malformed URLs, timestamps, UUIDs, hashes, and currency values", () => {
  const cases = [
    packageValue => { packageValue.evidence[0].url = "http://example.com"; },
    packageValue => { packageValue.created_at = "2026-12-02T12:00:00-05:00"; },
    packageValue => { packageValue.created_at = "2026-02-30T12:00:00Z"; },
    packageValue => { packageValue.product.product_id = "not-a-uuid"; },
    packageValue => { packageValue.product.output.sha256 = "abc"; },
    packageValue => { packageValue.listing_draft.suggested_price.amount = "-1.00"; },
    packageValue => { packageValue.listing_draft.suggested_price.currency = "usd"; },
  ];
  for (const mutate of cases) {
    const value = validPackage();
    mutate(value);
    assert.equal(validateProductPackage(value, { generators }).valid, false);
  }
});

test("readiness cannot be self-declared and unknown policy checks never pass", () => {
  const draft = validPackage();
  draft.status = "ready_for_owner_review";
  draft.product.output.generation_status = "not_generated";
  draft.product.output.sha256 = null;
  const result = validateProductPackage(draft, { generators });
  assert.equal(result.valid, true, result.errors?.join("\n"));
  assert.equal(result.package.status, "draft");
  assert.equal(result.readiness.ready, false);
  assert.ok(result.readiness.blockers.some(item => item.includes("generated product output")));
  const unknown = validPackage();
  unknown.platform_compliance.checks[0].result = "unknown";
  unknown.platform_compliance.overall = "unknown";
  const unknownResult = validateProductPackage(unknown, { generators });
  assert.equal(unknownResult.valid, true, unknownResult.errors?.join("\n"));
  assert.equal(unknownResult.package.status, "draft");
});

test("failed generation, policy, or independent verification blocks readiness", () => {
  const generation = validPackage();
  generation.product.output.generation_status = "failed";
  generation.product.output.sha256 = null;
  assert.equal(validateProductPackage(generation, { generators }).package.status, "blocked");
  const policy = validPackage();
  policy.platform_compliance.checks[0].result = "fail";
  policy.platform_compliance.overall = "fail";
  assert.equal(validateProductPackage(policy, { generators }).package.status, "blocked");
  const verification = validPackage();
  verification.verification.checks[0].result = "fail";
  verification.verification.status = "failed";
  assert.equal(validateProductPackage(verification, { generators }).package.status, "blocked");
});

test("generated outputs require an exact registered generator and matching media type", () => {
  assert.equal(validateProductPackage(validPackage()).valid, false);
  const mismatch = validPackage();
  mismatch.product.output.media_type = "application/pdf";
  assert.equal(validateProductPackage(mismatch, { generators }).valid, false);
  const unsupported = validPackage();
  unsupported.product.format = "docx";
  assert.equal(validateProductPackage(unsupported, { generators }).valid, false);
});

test("requires honest measured or explicitly unavailable Neurons usage and zero paid cost", () => {
  const inconsistent = validPackage();
  inconsistent.cost.neurons_used = 11;
  assert.equal(validateProductPackage(inconsistent, { generators }).valid, false);
  const unavailable = validPackage();
  unavailable.cost.neurons_before = null;
  unavailable.cost.neurons_after = null;
  unavailable.cost.neurons_used = null;
  unavailable.cost.notes = ["Neurons usage unavailable from this execution context."];
  assert.equal(validateProductPackage(unavailable, { generators }).valid, true);
  const paid = validPackage();
  paid.cost.paid_cost = "0.01";
  assert.equal(validateProductPackage(paid, { generators }).valid, false);
});

test("enforces specification complexity and canonical package byte limits", () => {
  const tooDeep = validPackage();
  tooDeep.product.specification = Array.from({ length: 10 }, (_, index) => index).reduceRight((value, index) => ({ ["level" + index]: value }), "deep");
  assert.equal(validateProductPackage(tooDeep, { generators }).valid, false);
  const tooLarge = validPackage();
  tooLarge.listing_draft.description = "x".repeat(PRODUCT_PACKAGE_LIMITS.maxBytes);
  assert.equal(validateProductPackage(tooLarge, { generators }).valid, false);
  assert.equal(PRODUCT_PACKAGE_LIMITS.maxBytes, 64 * 1024);
});

test("rejects prototype-pollution keys inside generator specifications", () => {
  const value = validPackage();
  value.product.specification = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(validateProductPackage(value, { generators }).valid, false);
});

test("an undecided marketplace or missing policy source cannot yield ready status", () => {
  const undecided = validPackage();
  undecided.platform_compliance.platform = "undecided";
  const undecidedResult = validateProductPackage(undecided, { generators });
  assert.equal(undecidedResult.valid, true, undecidedResult.errors?.join("\\n"));
  assert.equal(undecidedResult.package.status, "draft");
  assert.equal(undecidedResult.readiness.ready, false);
  assert.ok(undecidedResult.readiness.blockers.some(item => item.includes("marketplace must be selected")));

  const noSource = validPackage();
  noSource.platform_compliance.policy_sources = [];
  const noSourceResult = validateProductPackage(noSource, { generators });
  assert.equal(noSourceResult.valid, true, noSourceResult.errors?.join("\\n"));
  assert.equal(noSourceResult.package.status, "draft");
  assert.equal(noSourceResult.readiness.ready, false);
  assert.ok(noSourceResult.readiness.blockers.some(item => item.includes("policy source")));
});

test("a mismatched listing marketplace and compliance marketplace remain draft", () => {
  const value = validPackage();
  value.listing_draft.target_marketplace = "gumroad";
  const result = validateProductPackage(value, { generators });
  assert.equal(result.valid, true, result.errors?.join("\\n"));
  assert.equal(result.package.status, "draft");
  assert.equal(result.readiness.ready, false);
});
