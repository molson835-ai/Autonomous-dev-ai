import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, reconcileCsv } from "../products/ebay-inventory-audit/reconcile.mjs";

const active = rows => ["SKU,Title,Quantity", ...rows].join("\n");
const stock = rows => ["SKU,Title,Quantity,Location", ...rows].join("\n");
const issue = (result, type, sku) => result.issues.find(item => item.type === type && item.sku === sku);

test("preserves leading zeros and never matches numeric-looking identifiers", () => {
  const result = reconcileCsv(active(["00123,Zero padded,2"]), stock(["123,Unpadded,2,A"]));
  assert.equal(result.summary.matchedSkus, 0);
  assert.ok(issue(result, "active-listing-without-stock", "00123"));
  assert.ok(issue(result, "stock-not-listed", "123"));
});

test("preserves padded identifiers, flags whitespace, and does not auto-match", () => {
  const raw = "SKU,Title,Quantity\n SKU-7 ,Padded,2";
  assert.equal(parseCsv(raw)[0].sku, " SKU-7 ");
  const result = reconcileCsv(active(["SKU-7,Clean,2"]), stock([" SKU-7 ,Padded,2,A"]));
  assert.ok(issue(result, "identifier-whitespace", " SKU-7 "));
  assert.equal(result.summary.matchedSkus, 0);
  assert.ok(issue(result, "active-listing-without-stock", "SKU-7"));
});

test("treats null, empty, and whitespace-only identifiers as missing", () => {
  const result = reconcileCsv(active([",Empty,1", "   ,Whitespace,1"]), stock(["B-1,Valid,1,A"]));
  assert.equal(result.issues.filter(item => item.type === "listing-missing-sku").length, 2);
  assert.equal(result.summary.matchedSkus, 0);
});

test("distinguishes both-blank quantity from one-blank quantity and zero", () => {
  const result = reconcileCsv(
    active(["A-1,Both blank,", "A-2,One blank,", "A-3,Zero,0"]),
    stock(["A-1,Both blank,,A", "A-2,One blank,4,B", "A-3,Zero,,C"])
  );
  assert.ok(issue(result, "missing-quantity-both-sides", "A-1"));
  assert.ok(issue(result, "missing-quantity-one-side", "A-2"));
  assert.ok(issue(result, "missing-quantity-one-side", "A-3"));
  assert.equal(issue(result, "quantity-mismatch", "A-3"), undefined);
});

test("quarantines every duplicate row in either source and never sums quantities", () => {
  const cases = [
    { a: ["A-1,One,1"], b: ["A-1,One,1,A", "A-1,Two,2,B"], type: "duplicate-inventory-sku", rows: /inventory:2;3/ },
    { a: ["B-2,One,1", "B-2,Two,2"], b: ["B-2,One,3,A"], type: "duplicate-listing-sku", rows: /active:2;3/ },
    { a: ["C-3,One,1", "C-3,Two,2"], b: ["C-3,One,1,A", "C-3,Two,2,B"], type: "duplicate-listing-sku", rows: /active:2;3/ }
  ];
  for (const item of cases) {
    const result = reconcileCsv(active(item.a), stock(item.b));
    assert.equal(result.summary.matchedSkus, 0);
    assert.equal(result.summary.quarantinedSkus, 1);
    assert.ok(result.issues.some(entry => entry.type === item.type && entry.sku === item.a[0].split(",")[0] && item.rows.test(entry.rows)));
    assert.equal(result.issues.some(entry => ["quantity-mismatch", "active-listing-without-stock", "stock-not-listed"].includes(entry.type)), false);
  }
});

test("malformed numeric strings are rejected rather than coerced", () => {
  const result = reconcileCsv(active(["N-1,Malformed,1O"]), stock(["N-1,Valid,10,A"]));
  assert.equal(result.summary.matchedSkus, 0);
  assert.ok(issue(result, "invalid-listing-quantity", "N-1"));
  assert.equal(result.issues.some(item => item.type === "quantity-mismatch" && item.sku === "N-1"), false);
});

test("all generated discrepancy types retain source row provenance", () => {
  const result = reconcileCsv(active(["A-1,Item,1", "A-2,No stock,1"]), stock(["A-1,Item,2,A", "B-2,Not listed,1,B"]));
  for (const item of result.issues) assert.ok(item.rows, `missing provenance for ${item.type}`);
});

test("CSV parser retains raw field whitespace while still normalizing headers", () => {
  const rows = parseCsv(" SKU ,Title,Quantity\n 00123 ,Item,0");
  assert.equal(rows[0].sku, " 00123 ");
});
