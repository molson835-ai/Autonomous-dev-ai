import test from "node:test";
import assert from "node:assert/strict";
import {
  parseXlsxAcceptanceSpecification,
} from "../agent/lib/xlsx-acceptance-input.mjs";

const validSpecification = {
  title: "Synthetic inventory acceptance test",
  expectedRecords: [{ sku: "00123", expected_qty: 5, expected_cost: 2.5 }],
  countedRecords: [{ item_code: "00123", on_hand: 3, unit_cost: 2.75 }],
  expectedIdentifierField: "sku",
  countedIdentifierField: "item_code",
  comparisons: [
    { name: "quantity", expectedField: "expected_qty", countedField: "on_hand", kind: "quantity" },
    { name: "unit cost", expectedField: "expected_cost", countedField: "unit_cost", kind: "cost" },
  ],
};

test("accepts the documented flat-scalar XLSX specification shape", () => {
  const result = parseXlsxAcceptanceSpecification(validSpecification);
  assert.equal(result.ok, true);
  assert.deepEqual(result.specification, validSpecification);
});

test("returns bounded field-path diagnostics for malformed nested input", () => {
  const result = parseXlsxAcceptanceSpecification({
    ...validSpecification,
    expectedRecords: [{ sku: "00123", nested: { unsupported: true } }],
    comparisons: [{ name: "quantity", expectedField: "expected_qty", countedField: "on_hand", kind: "weight" }],
    unexpected: "not allowed",
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "invalid_xlsx_specification");
  assert.ok(result.details.some(issue => issue.path.startsWith("expectedRecords.0.nested")));
  assert.ok(result.details.some(issue => issue.path === "comparisons.0.kind"));
  assert.ok(result.details.some(issue => issue.path === "unexpected"));
  assert.doesNotMatch(JSON.stringify(result), /00123|unsupported|not allowed/);
  assert.ok(result.details.length <= 30);
});

test("rejects arrays and empty record collections without throwing", () => {
  for (const value of [null, [], { ...validSpecification, expectedRecords: [] }]) {
    const result = parseXlsxAcceptanceSpecification(value);
    assert.equal(result.ok, false);
    assert.equal(result.error, "invalid_xlsx_specification");
  }
});
