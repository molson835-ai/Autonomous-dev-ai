import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildXlsxAcceptancePackage } from "../agent/lib/xlsx-acceptance-package.mjs";
import { createAndVerifyXlsxProductPackage } from "../agent/lib/product-package-creation.mjs";
import { validateProductPackage } from "../agent/lib/product-package-policy.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "../agent/lib/product-generator-registry.mjs";
import { parseXlsxAcceptanceSpecification } from "../agent/lib/xlsx-acceptance-input.mjs";

const input = () => ({
  packageId: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  productId: "a4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  createdAt: "2026-12-13T12:00:00.000Z",
  specification: {
    title: "Synthetic inventory acceptance test",
    expectedRecords: [{ sku: "00123", expected_qty: 5, expected_cost: 2.5 }],
    countedRecords: [{ item_code: "00123", on_hand: 3, unit_cost: 2.75 }],
    expectedIdentifierField: "sku",
    countedIdentifierField: "item_code",
    comparisons: [
      { name: "quantity", expectedField: "expected_qty", countedField: "on_hand", kind: "quantity" },
      { name: "unit cost", expectedField: "expected_cost", countedField: "unit_cost", kind: "cost" },
    ],
  },
});

test("builds a valid canonical draft without invented evidence, policy, or cost readings", () => {
  const draft = buildXlsxAcceptancePackage(input());
  const result = validateProductPackage(draft, { generators: PRODUCT_GENERATOR_REGISTRY });
  assert.equal(result.valid, true, result.errors?.join("\n"));
  assert.equal(result.package.status, "draft");
  assert.deepEqual(result.package.evidence, []);
  assert.equal(result.package.platform_compliance.platform, "undecided");
  assert.equal(result.package.platform_compliance.overall, "unknown");
  assert.equal(result.package.product.output.generation_status, "not_generated");
  assert.equal(result.package.cost.neurons_before, null);
  assert.equal(result.package.cost.neurons_after, null);
  assert.equal(result.package.cost.neurons_used, null);
  assert.equal(result.package.cost.paid_cost, "0");
});

test("typed acceptance input completes generation, canonical storage, and exact read-back", async () => {
  const draft = buildXlsxAcceptancePackage(input());
  let storedPackage;
  let storedDigest;
  const request = async (path, init = {}) => {
    if (path === "v1/product-packages" && init.method === "POST") {
      storedPackage = init.body.package;
      const validated = validateProductPackage(storedPackage, { generators: PRODUCT_GENERATOR_REGISTRY });
      assert.equal(validated.valid, true, validated.errors?.join("\n"));
      storedDigest = createHash("sha256").update(validated.canonicalJson).digest("hex");
      return { stored: true, duplicate: false, package: { id: storedPackage.package_id, sha256: storedDigest } };
    }
    assert.equal(path, "v1/product-packages/" + draft.package_id);
    return { package: storedPackage, metadata: { id: draft.package_id, sha256: storedDigest } };
  };

  const result = await createAndVerifyXlsxProductPackage({
    package: draft,
    idempotencyKey: "b4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
    request,
  });

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.package.status, "draft");
  assert.equal(result.package.product.output.generation_status, "generated");
  assert.match(result.package.product.output.sha256, /^[a-f0-9]{64}$/);
  assert.equal(result.package.verification.status, "passed");
  assert.equal(result.persistence.stored, true);
  assert.equal(result.persistence.read_back_and_verified, true);
  assert.equal(result.persistence.binary_persisted, false);
  assert.equal(result.package.cost.paid_cost, "0");
  assert.equal(result.package.cost.neurons_used, null);
  assert.deepEqual(result.package.evidence, []);
});


test("acceptance parser limits are aligned with canonical manifest limits", () => {
  const specification = input().specification;
  const maxRecords = {
    ...specification,
    expectedRecords: Array.from({ length: 50 }, (_, index) => ({
      sku: String(index).padStart(5, "0"),
      ...Object.fromEntries(Array.from({ length: 11 }, (_, field) => [`expected_${field}`, index + field])),
    })),
    countedRecords: Array.from({ length: 50 }, (_, index) => ({
      item_code: String(index).padStart(5, "0"),
      ...Object.fromEntries(Array.from({ length: 11 }, (_, field) => [`counted_${field}`, index + field])),
    })),
  };
  const parsed = parseXlsxAcceptanceSpecification(maxRecords);
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  const draft = buildXlsxAcceptancePackage({ ...input(), specification: parsed.specification });
  const validated = validateProductPackage(draft, { generators: PRODUCT_GENERATOR_REGISTRY });
  assert.equal(validated.valid, true, validated.errors?.join("\\n"));
});

test("acceptance parser rejects record counts and shapes that the manifest cannot store", () => {
  const tooMany = {
    ...input().specification,
    expectedRecords: Array.from({ length: 51 }, (_, index) => ({ sku: String(index) })),
  };
  const countResult = parseXlsxAcceptanceSpecification(tooMany);
  assert.equal(countResult.ok, false);
  assert.ok(countResult.details.some(detail => detail.path === "expectedRecords"));

  const tooManyFields = {
    ...input().specification,
    expectedRecords: [Object.fromEntries(Array.from({ length: 13 }, (_, index) => [`field_${index}`, index]))],
  };
  const fieldResult = parseXlsxAcceptanceSpecification(tooManyFields);
  assert.equal(fieldResult.ok, false);
  assert.ok(fieldResult.details.some(detail => detail.path === "expectedRecords.0"));

  const tooLongValue = {
    ...input().specification,
    expectedRecords: [{ sku: "x".repeat(4_001) }],
  };
  const stringResult = parseXlsxAcceptanceSpecification(tooLongValue);
  assert.equal(stringResult.ok, false);
  assert.ok(stringResult.details.some(detail => detail.path === "expectedRecords.0.sku"));
});

test("acceptance parser rejects specifications too large for the canonical package envelope", () => {
  const oversized = {
    ...input().specification,
    expectedRecords: [{ sku: "x".repeat(4_000), expected_qty: 1 }],
    countedRecords: [{ item_code: "y".repeat(4_000), on_hand: 1 }],
    title: "z".repeat(100),
  };
  // Repeat bounded records until the aggregate specification exceeds 48 KiB.
  oversized.expectedRecords = Array.from({ length: 7 }, (_, index) => ({
    sku: String(index),
    notes: "x".repeat(4_000),
  }));
  oversized.countedRecords = Array.from({ length: 7 }, (_, index) => ({
    item_code: String(index),
    notes: "y".repeat(4_000),
  }));
  const result = parseXlsxAcceptanceSpecification(oversized);
  assert.equal(result.ok, false);
  assert.equal(result.details[0].path, "specification");
  assert.equal(result.details[0].code, "too_big");
});
