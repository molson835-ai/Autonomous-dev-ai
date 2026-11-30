import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import assert from "node:assert/strict";
import { parseCsv, reconcileCsv, issuesToCsv } from "../products/ebay-inventory-audit/reconcile.mjs";

test("parses quoted commas, escaped quotes, BOM, and Windows newlines", () => {
  const rows = parseCsv('\uFEFFSKU,Title,Quantity\r\nA-1,"Lantern, large",2\r\nB-2,"A ""quoted"" item",1\r\n');
  assert.equal(rows[0].title, "Lantern, large");
  assert.equal(rows[1].title, 'A "quoted" item');
  assert.equal(rows[1].quantity, "1");
});

test("matches unique SKUs and quarantines duplicate rows without summing", () => {
  const active = [
    "SKU,Title,Quantity",
    "A-1,Lantern,3",
    "B-2,Tote,2",
    "B-2,Tote duplicate row,1",
    "C-3,Bottle,1"
  ].join("\n");
  const inventory = [
    "SKU,Title,Quantity,Location",
    "A-1,Lantern,2,Bin A",
    "B-2,Tote,3,Bin B",
    "D-4,Gloves,4,Bin D"
  ].join("\n");
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.activeSkus, 2);
  assert.equal(result.summary.inventorySkus, 2);
  assert.equal(result.summary.matchedSkus, 1);
  assert.ok(result.issues.some(issue => issue.type === "quantity-mismatch" && issue.sku === "A-1"));
  assert.ok(result.issues.some(issue => issue.type === "active-listing-without-stock" && issue.sku === "C-3"));
  assert.ok(result.issues.some(issue => issue.type === "stock-not-listed" && issue.sku === "D-4"));
  assert.ok(result.issues.some(issue => issue.type === "duplicate-listing-sku" && issue.sku === "B-2"));
  const duplicate = result.issues.find(issue => issue.type === "duplicate-listing-sku");
  assert.match(duplicate.rows, /active:3;4/);
  assert.equal(result.issues.some(issue => issue.sku === "B-2" && ["active-listing-without-stock", "stock-not-listed"].includes(issue.type)), false);
});

test("flags blank SKUs and invalid quantities without silently matching them", () => {
  const active = "SKU,Title,Quantity\n,Unknown SKU,1\nBAD,Invalid quantity,-1\n";
  const inventory = "SKU,Title,Quantity,Location\n,Unidentified stock,2,A1\nBAD,Invalid stock,-1,A2\n";
  const result = reconcileCsv(active, inventory);
  assert.ok(result.issues.some(issue => issue.type === "listing-missing-sku"));
  assert.ok(result.issues.some(issue => issue.type === "inventory-missing-sku"));
  assert.ok(result.issues.some(issue => issue.type === "invalid-listing-quantity"));
  assert.ok(result.issues.some(issue => issue.type === "invalid-inventory-quantity"));
});

test("recognizes normalized aliases with punctuation in the original header", () => {
  const active = "Custom label (SKU),Item title,Available quantity\nX-2,Widget,4";
  const inventory = "SKU,Title,Quantity,Location\nX-2,Widget,4,Shelf B";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedSkus, 1);
  assert.equal(result.issues.length, 0);
});

test("accepts common Seller Hub header aliases", () => {
  const active = "Custom label (SKU),Item title,Available quantity\nX-1,Widget,4";
  const inventory = "Seller SKU,Product title,Qty,Bin\nX-1,Widget,4,Top shelf";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedSkus, 1);
  assert.equal(result.issues.length, 0);
});

test("accepts the official eBay Active Listings report header names", () => {
  const active = "Item number,Title,Variation,Custom label,Available quantity\n123456789012,Widget,,SKU-42,4";
  const inventory = "SKU,Title,Quantity,Location\nSKU-42,Widget,4,Shelf A";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedSkus, 1);
  assert.equal(result.issues.length, 0);
});

test("rejects trailing characters after a quoted CSV field", () => {
  assert.throws(
    () => parseCsv('SKU,Title,Quantity\nA-1,"Lantern"x,2'),
    /unexpected characters after a closing quote/
  );
  assert.throws(
    () => parseCsv('SKU,Title,Quantity\nA-1,La"ntern,2'),
    /quote inside an unquoted field/
  );
  assert.equal(parseCsv('SKU,Title,Quantity\nA-1,"Lantern",2')[0].title, "Lantern");
});

test("rejects empty, malformed, or missing required columns", () => {
  assert.throws(() => parseCsv(""), /empty/);
  assert.throws(() => parseCsv('SKU,Title\nA-1,"unclosed'), /unclosed quoted/);
  assert.throws(() => reconcileCsv("Title,Quantity\nItem,1", "SKU,Quantity\nA,1"), /Missing SKU/);
  assert.throws(() => reconcileCsv("SKU,Title\nA,Item", "SKU,Quantity\nA,1"), /Missing quantity/);
});

test("exports issue reports with safe CSV escaping", () => {
  const csv = issuesToCsv([{
    severity: "error", type: "quantity-mismatch", sku: "A-1",
    title: 'Lantern, "large"', activeQuantity: 3, stockQuantity: 2,
    location: "Bin A", details: "Review, then correct"
  }]);
  assert.match(csv, /"Lantern, ""large"""/);
  assert.match(csv, /"Review, then correct"/);
});

test("neutralizes spreadsheet formulas in untrusted exported text fields", () => {
  const csv = issuesToCsv([{
    severity: "warning", type: "data-quality", sku: "=HYPERLINK(\"https://bad.example\",\"click\")",
    title: "  +SUM(1,1)", activeQuantity: 0, stockQuantity: 0,
    location: "@cmd", details: "-1+2"
  }]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /"'  \+SUM/);
  assert.match(csv, /'@cmd/);
  assert.match(csv, /'-1\+2/);
});


test("rejects rows with missing or extra columns instead of silently shifting data", () => {
  assert.throws(() => parseCsv("SKU,Title,Quantity\nA-1,Lantern"), /Row 2 has 2 columns; the header has 3/);
  assert.throws(() => parseCsv("SKU,Title,Quantity\nA-1,Lantern,2,unexpected"), /Row 2 has 4 columns; the header has 3/);
  assert.equal(parseCsv("SKU,Title,Quantity\nA-1,Lantern,2")[0].quantity, "2");
});

test("rejects CSV input above the bounded row count", () => {
  const lines = ["SKU,Title,Quantity"];
  for (let i = 0; i < 100001; i += 1) lines.push(`SKU-${i},Item,${i}`);
  assert.throws(() => parseCsv(lines.join("\n")), /100,000 data-row limit/);
});


test("seller audit UI accepts CSV filenames independent of Android MIME types and gives selection feedback", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const html = readFileSync(resolve(root, "products/ebay-inventory-audit/index.html"), "utf8");
  assert.match(html, /file\.name\.toLowerCase\(\)\.endsWith\("\.csv"\)/);
  assert.match(html, /Both CSV files selected\. Tap Run reconciliation\./);
  assert.doesNotMatch(html, /\\\\\.csv\$\/i\.test/);
});

test("deployed seller audit copies stay byte-for-byte aligned with the canonical product", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  for (const file of ["index.html", "reconcile.mjs"]) {
    const canonical = readFileSync(resolve(root, "products/ebay-inventory-audit", file), "utf8");
    for (const copy of ["public/products/ebay-inventory-audit", "apps/web/public/products/ebay-inventory-audit"]) {
      assert.equal(readFileSync(resolve(root, copy, file), "utf8"), canonical, `${copy}/${file} is stale`);
    }
  }
});


test("sample CSV downloads use same-origin static files for mobile reliability", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const html = readFileSync(resolve(root, "products/ebay-inventory-audit/index.html"), "utf8");
  assert.match(html, /href="\/products\/ebay-inventory-audit\/samples\/sample-active-listings\.csv" download="sample-active-listings\.csv"/);
  assert.match(html, /href="\/products\/ebay-inventory-audit\/samples\/sample-physical-inventory\.csv" download="sample-physical-inventory\.csv"/);
  assert.doesNotMatch(html, /sampleActive|sampleInventory|const downloadSample/, "sample downloads must not depend on JavaScript click handlers");
  const activeSample = readFileSync(resolve(root, "products/ebay-inventory-audit/samples/sample-active-listings.csv"), "utf8");
  const inventorySample = readFileSync(resolve(root, "products/ebay-inventory-audit/samples/sample-physical-inventory.csv"), "utf8");
  assert.ok(activeSample.startsWith("\uFEFFSKU,Title,Quantity"));
  assert.ok(inventorySample.startsWith("\uFEFFSKU,Title,Quantity,Location"));
  const result = reconcileCsv(activeSample, inventorySample);
  assert.equal(result.summary.activeRows, 3);
  assert.equal(result.summary.inventoryRows, 3);
  assert.equal(result.summary.matchedSkus, 2);
  assert.equal(result.summary.errors, 2);
  assert.equal(result.summary.warnings, 1);
});

test("shows listed quantity as reference only and never treats it as physical stock", () => {
  const active = "Item number,Title,Custom label,Available quantity\\n123456789012,Widget,,4";
  const inventory = "Item number,Title,SKU,Quantity,Location,Listed Quantity (reference only)\\n123456789012,Widget,, ,Shelf A,4";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedByItemNumber, 1);
  assert.equal(result.summary.inventoryRowsWithReferenceQuantity, 1);
  assert.equal(result.issues[0].type, "missing-quantity-one-side");
  assert.equal(result.issues[0].stockQuantity, "");
  assert.equal(result.issues[0].referenceQuantity, "4");
  assert.match(issuesToCsv(result.issues), /listed_quantity_reference_only/);
});

test("falls back to matching eBay item numbers only when SKU is blank on both sides", () => {
  const active = "Item number,Title,Custom label,Available quantity\n123456789012,Widget,,4";
  const inventory = "Item number,Title,SKU,Quantity,Location\n123456789012,Widget,,4,Shelf A";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedSkus, 1);
  assert.equal(result.summary.matchedByItemNumber, 1);
  assert.equal(result.summary.errors, 0);
  assert.equal(result.summary.warnings, 0);
  assert.equal(result.issues.length, 0);
});

test("does not compare an SKU on one side with an item number on the other", () => {
  const active = "Item number,Title,SKU,Quantity\n123456789012,Widget,SKU-1,4";
  const inventory = "Item number,Title,SKU,Quantity\n123456789012,Widget,,4";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedSkus, 0);
  assert.ok(result.issues.some(issue => issue.type === "active-listing-without-stock"));
  assert.ok(result.issues.some(issue => issue.type === "stock-not-listed"));
});

test("quarantines duplicate item-number fallback identifiers", () => {
  const active = "Item number,Title,SKU,Quantity\n123456789012,Widget A,,1\n123456789012,Widget B,,1";
  const inventory = "Item number,Title,SKU,Quantity\n123456789012,Widget,,2";
  const result = reconcileCsv(active, inventory);
  assert.equal(result.summary.matchedSkus, 0);
  assert.ok(result.issues.some(issue => issue.type === "duplicate-listing-sku" && issue.identifierType === "Item number"));
});
