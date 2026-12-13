import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildXlsxAcceptancePackage } from "../agent/lib/xlsx-acceptance-package.mjs";
import { createAndVerifyXlsxProductPackage } from "../agent/lib/product-package-creation.mjs";
import { validateProductPackage } from "../agent/lib/product-package-policy.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "../agent/lib/product-generator-registry.mjs";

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
