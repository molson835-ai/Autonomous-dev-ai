import test from "node:test";
import assert from "node:assert/strict";
import {
  PRODUCT_GENERATOR_IDS,
  PRODUCT_GENERATOR_REGISTRY,
  PRODUCT_GENERATOR_VERSIONS,
} from "../agent/lib/product-generator-registry.mjs";
import { validateProductPackage } from "../agent/lib/product-package-policy.mjs";

const packageFixture = () => ({
  schema: "eve.product-package/v1",
  package_id: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  created_at: "2026-12-03T12:00:00Z",
  status: "draft",
  opportunity: {
    niche: "Small inventory sellers",
    intended_user: "Independent sellers",
    problem_statement: "Compare expected and counted stock.",
    feasibility_summary: "A deterministic workbook flags quantity differences.",
    unknowns: [],
  },
  evidence: [{
    evidence_id: "source-1",
    url: "https://example.com/research",
    retrieved_at: "2026-12-03T12:00:00Z",
    claim: "A source describes inventory reconciliation.",
    claim_type: "source_claim",
    confidence: "medium",
    limitations: ["No demand validation."],
  }],
  product: {
    product_id: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6b",
    format: "xlsx",
    generator_id: PRODUCT_GENERATOR_IDS.inventoryXlsx,
    generator_version: PRODUCT_GENERATOR_VERSIONS.inventoryXlsx,
    specification: {},
    output: {
      filename: "inventory-discrepancy-report.xlsx",
      media_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sha256: "a".repeat(64),
      generation_status: "generated",
    },
  },
  listing_draft: {
    target_marketplace: "undecided",
    title: "Inventory Discrepancy Checker",
    description: "A deterministic inventory comparison workbook.",
    tags: ["inventory"],
    suggested_price: { amount: "0", currency: "USD", rationale: "Not priced.", status: "hypothesis_only" },
    usage_instructions: ["Supply expected and counted records."],
    limitations: ["Synthetic fixtures only."],
  },
  platform_compliance: {
    platform: "undecided",
    checked_at: null,
    policy_sources: [],
    checks: [{ requirement: "No prohibited content", result: "pass", evidence: "Internal scope check." }],
    overall: "pass",
  },
  verification: {
    status: "passed",
    method: "Independent workbook reopen and inspection.",
    independent_checker: "xlsx-independent-checker",
    checker_version: "1.0.0",
    checks: [{ name: "Workbook structure", result: "pass", details: "Three expected sheets." }],
    limitations: ["No customer workbook tested."],
  },
  cost: {
    recorded_at: "2026-12-03T12:00:00Z",
    neurons_before: null,
    neurons_after: null,
    neurons_used: null,
    other_free_quota_usage: [],
    paid_cost: "0",
    notes: ["Neurons usage unavailable from this execution context."],
  },
});

test("registers the implemented general table and inventory XLSX generator versions", () => {
  assert.deepEqual(Object.keys(PRODUCT_GENERATOR_REGISTRY).sort(), ["svg-poster-collection", "xlsx-general-table", "xlsx-inventory-checker"]);
  assert.deepEqual(PRODUCT_GENERATOR_REGISTRY[PRODUCT_GENERATOR_IDS.generalXlsx], [
    { version: "1.0.0", formats: ["xlsx"] },
  ]);
  assert.deepEqual(PRODUCT_GENERATOR_REGISTRY[PRODUCT_GENERATOR_IDS.inventoryXlsx], [
    { version: "1.0.0", formats: ["xlsx"] },
  ]);
  assert.equal(Object.isFrozen(PRODUCT_GENERATOR_REGISTRY[PRODUCT_GENERATOR_IDS.inventoryXlsx][0]), true);
  assert.equal(PRODUCT_GENERATOR_REGISTRY[PRODUCT_GENERATOR_IDS.svgPosterCollection][0].formats[0], "zip");
  assert.equal(Object.isFrozen(PRODUCT_GENERATOR_REGISTRY), true);
  assert.equal(Object.isFrozen(PRODUCT_GENERATOR_REGISTRY[PRODUCT_GENERATOR_IDS.svgPosterCollection][0]), true);
});

test("registered XLSX generator is accepted by package validation", () => {
  const result = validateProductPackage(packageFixture(), { generators: PRODUCT_GENERATOR_REGISTRY });
  assert.equal(result.valid, true, result.errors?.join("\n"));
});

test("registered general table XLSX generator is accepted by package validation", () => {
  const fixture = packageFixture();
  fixture.product.generator_id = PRODUCT_GENERATOR_IDS.generalXlsx;
  fixture.product.generator_version = PRODUCT_GENERATOR_VERSIONS.generalXlsx;
  fixture.product.output.filename = "general-data-workbook.xlsx";
  const result = validateProductPackage(fixture, { generators: PRODUCT_GENERATOR_REGISTRY });
  assert.equal(result.valid, true, result.errors?.join("\n"));
});

test("unknown generator versions and formats remain unsupported", () => {
  const wrongVersion = packageFixture();
  wrongVersion.product.generator_version = "9.9.9";
  assert.equal(validateProductPackage(wrongVersion, { generators: PRODUCT_GENERATOR_REGISTRY }).valid, false);

  const wrongFormat = packageFixture();
  wrongFormat.product.format = "pdf";
  wrongFormat.product.output.media_type = "application/pdf";
  assert.equal(validateProductPackage(wrongFormat, { generators: PRODUCT_GENERATOR_REGISTRY }).valid, false);

  const wrongId = packageFixture();
  wrongId.product.generator_id = "unreviewed-generator";
  assert.equal(validateProductPackage(wrongId, { generators: PRODUCT_GENERATOR_REGISTRY }).valid, false);
});
  assert.equal(PRODUCT_GENERATOR_REGISTRY[PRODUCT_GENERATOR_IDS.svgPosterCollection][0].formats[0], "zip");

test("registered SVG poster ZIP generator is accepted by package validation", () => {
  const fixture = packageFixture();
  fixture.product.format = "zip";
  fixture.product.generator_id = PRODUCT_GENERATOR_IDS.svgPosterCollection;
  fixture.product.generator_version = PRODUCT_GENERATOR_VERSIONS.svgPosterCollection;
  fixture.product.output.filename = "original-kids-poster-collection.zip";
  fixture.product.output.media_type = "application/zip";
  const result = validateProductPackage(fixture, { generators: PRODUCT_GENERATOR_REGISTRY });
  assert.equal(result.valid, true, result.errors?.join("\n"));
});
