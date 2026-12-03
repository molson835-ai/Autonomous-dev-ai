import test from "node:test";
import assert from "node:assert/strict";
import { reconcileInventory } from "../agent/lib/inventory-reconciliation.mjs";

const input = (expectedRecords, countedRecords, overrides = {}) => ({
  expectedRecords,
  countedRecords,
  expectedIdentifierField: "sku",
  countedIdentifierField: "item_code",
  comparisons: [
    { name: "quantity", expectedField: "expected_qty", countedField: "on_hand", kind: "quantity" },
    { name: "unit_cost", expectedField: "expected_cost", countedField: "unit_cost", kind: "cost" },
  ],
  ...overrides,
});

test("matches exact string identifiers and preserves leading zeroes", () => {
  const result = reconcileInventory(input(
    [{ sku: "00123", expected_qty: "2", expected_cost: "1.25" }],
    [{ item_code: "00123", on_hand: 2, unit_cost: 1.25 }],
  ));
  assert.equal(result.status, "ok");
  assert.equal(result.matched_identifier_count, 1);
  assert.equal(result.clean_match_count, 1);
  assert.equal(result.matches[0].identifier, "00123");
  assert.deepEqual(result.exceptions, []);
});

test("trims identifier edges but remains case-sensitive and does not fuzzy match", () => {
  const result = reconcileInventory(input(
    [{ sku: " ABC ", expected_qty: 1, expected_cost: 2 }, { sku: "abc", expected_qty: 1, expected_cost: 2 }],
    [{ item_code: "ABC", on_hand: 1, unit_cost: 2 }, { item_code: "AB", on_hand: 1, unit_cost: 2 }],
  ));
  assert.equal(result.matched_identifier_count, 1);
  assert.equal(result.matches[0].identifier, "ABC");
  assert.ok(result.exceptions.some((item) => item.type === "unmatched_expected" && item.identifier === "abc"));
  assert.ok(result.exceptions.some((item) => item.type === "unmatched_counted" && item.identifier === "AB"));
});

test("flags missing identifiers and all rows involved in duplicates without guessing matches", () => {
  const result = reconcileInventory(input(
    [{ sku: "", expected_qty: 1, expected_cost: 1 }, { sku: "DUP", expected_qty: 1, expected_cost: 1 }, { sku: "DUP", expected_qty: 2, expected_cost: 1 }],
    [{ item_code: "DUP", on_hand: 1, unit_cost: 1 }],
  ));
  assert.equal(result.matched_identifier_count, 0);
  assert.equal(result.exception_counts.missing_identifier, 1);
  assert.equal(result.exception_counts.duplicate_identifier, 2);
  assert.equal(result.exception_counts.ambiguous_identifier, 1);
  assert.equal(result.exception_counts.unmatched_counted, undefined);
});

test("flags blank and invalid quantities or costs rather than treating them as zero", () => {
  const result = reconcileInventory(input(
    [
      { sku: "A", expected_qty: "", expected_cost: "2" },
      { sku: "B", expected_qty: "not-a-number", expected_cost: "2" },
      { sku: "C", expected_qty: "1", expected_cost: "1,200.00" },
    ],
    [
      { item_code: "A", on_hand: "0", unit_cost: "2" },
      { item_code: "B", on_hand: "1", unit_cost: "2" },
      { item_code: "C", on_hand: "1", unit_cost: "1200" },
    ],
  ));
  assert.equal(result.exception_counts.missing_comparison_value, 1);
  assert.equal(result.exception_counts.invalid_comparison_value, 2);
  assert.equal(result.clean_match_count, 0);
});

test("reports numeric quantity and cost differences with signed deltas", () => {
  const result = reconcileInventory(input(
    [{ sku: "A", expected_qty: "5", expected_cost: "2.50" }],
    [{ item_code: "A", on_hand: "3", unit_cost: "2.75" }],
  ));
  assert.equal(result.exception_counts.value_mismatch, 2);
  assert.deepEqual(result.exceptions.map((item) => item.difference), [-2, 0.25]);
});

test("rejects inconsistent schemas, missing mapped columns, and malformed inputs", () => {
  assert.equal(reconcileInventory(input(
    [{ sku: "A", expected_qty: 1, expected_cost: 1 }, { sku: "B", expected_qty: 1 }],
    [{ item_code: "A", on_hand: 1, unit_cost: 1 }],
  )).status, "invalid_input");
  assert.equal(reconcileInventory(input(
    [{ sku: "A", expected_qty: 1, expected_cost: 1 }],
    [{ item_code: "A", on_hand: 1 }],
  )).status, "invalid_input");
  assert.equal(reconcileInventory(input([], [])).status, "invalid_input");
  assert.equal(reconcileInventory({ ...input([], []), extra: true }).status, "invalid_input");
});

test("enforces record, field, scalar, and decimal bounds", () => {
  const tooMany = Array.from({ length: 501 }, (_, i) => ({ sku: String(i), expected_qty: 1, expected_cost: 1 }));
  assert.equal(reconcileInventory(input(tooMany, [{ item_code: "1", on_hand: 1, unit_cost: 1 }])).status, "invalid_input");
  assert.equal(reconcileInventory(input(
    [{ sku: "A", expected_qty: {}, expected_cost: 1 }],
    [{ item_code: "A", on_hand: 1, unit_cost: 1 }],
  )).status, "invalid_input");
  assert.equal(reconcileInventory(input(
    [{ sku: "A", expected_qty: -1, expected_cost: 1 }],
    [{ item_code: "A", on_hand: 1, unit_cost: 1 }],
  )).exception_counts.invalid_comparison_value, 1);
});

test("does not mutate either source export", () => {
  const expected = [{ sku: " A ", expected_qty: "2", expected_cost: "3.00" }];
  const counted = [{ item_code: "A", on_hand: "2", unit_cost: "3" }];
  const before = structuredClone({ expected, counted });
  reconcileInventory(input(expected, counted));
  assert.deepEqual({ expected, counted }, before);
});

test("100-row synthetic fixture yields deterministic exception results across three runs", () => {
  const expected = Array.from({ length: 100 }, (_, index) => ({
    sku: "SKU-" + String(index + 1).padStart(3, "0"),
    expected_qty: String((index % 8) + 1),
    expected_cost: "4.25",
  }));
  const counted = expected.map((row) => ({
    item_code: row.sku,
    on_hand: row.expected_qty,
    unit_cost: row.expected_cost,
  }));
  // Seed 21 known exceptions across missing/duplicate IDs, unmatched rows,
  // quantity and cost differences, and invalid/blank values.
  expected[0].expected_qty = "";
  counted[1].on_hand = "bad";
  counted[2].unit_cost = "4.50";
  counted[3].on_hand = "99";
  expected[4].expected_cost = "-1";
  expected[5].sku = "";
  counted[6].item_code = "";
  expected[7].sku = "DUP";
  expected[8].sku = "DUP";
  counted[9].item_code = "DUP";
  counted[10].item_code = "ONLY-COUNTED";
  expected[11].sku = "ONLY-EXPECTED";
  counted[12].unit_cost = "";
  expected[13].expected_qty = "1e3";
  counted[14].on_hand = "2.5";
  expected[15].expected_cost = "1,000";
  counted[16].unit_cost = "$4.25";
  counted[17].on_hand = "0";
  expected[18].expected_qty = "0";
  counted[19].unit_cost = "0";
  counted[20].on_hand = "1.5";

  const first = reconcileInventory(input(expected, counted));
  const second = reconcileInventory(input(expected, counted));
  const third = reconcileInventory(input(expected, counted));
  assert.equal(first.status, "ok");
  assert.deepEqual(second, first);
  assert.deepEqual(third, first);
  assert.ok(first.exception_count >= 21);
  assert.equal(first.expected_count, 100);
  assert.equal(first.counted_count, 100);
});
