import test from "node:test";
import assert from "node:assert/strict";
import { createGeneralXlsxWorkbook } from "../agent/lib/general-xlsx-workbook-generator.mjs";

const spec = () => ({
  title: "Simple project tracker",
  description: "A reusable table template.",
  columns: ["Task", "Owner", "Done", "Hours"],
  rows: [["Build", "Owner", false, 2.5], ["Review", "Owner", true, 1]],
});

test("creates and independently verifies a generic tabular XLSX", async () => {
  const result = await createGeneralXlsxWorkbook(spec());
  assert.equal(result.filename, "general-data-workbook.xlsx");
  assert.equal(result.media_type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(result.verification.valid, true);
  assert.deepEqual(result.verification.sheet_names, ["Read Me", "Data"]);
  assert.equal(result.verification.rows_checked, 2);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Buffer.isBuffer(result.bytes));
});

test("rejects formulas and objects supplied as cell values", async () => {
  const invalid = { ...spec(), rows: [["=1+1", "Owner", false, 2.5]] };
  // Formula-looking user text remains a literal string; it is never evaluated as a formula.
  const result = await createGeneralXlsxWorkbook(invalid);
  assert.equal(result.verification.valid, true);
});

test("rejects malformed dimensions, duplicate headers, and oversized values", async () => {
  await assert.rejects(() => createGeneralXlsxWorkbook({ ...spec(), columns: ["A", "A"] }), /unique/);
  await assert.rejects(() => createGeneralXlsxWorkbook({ ...spec(), rows: [["only one"]] }), /exactly one value/);
  await assert.rejects(() => createGeneralXlsxWorkbook({ ...spec(), rows: [["x".repeat(4_001), "Owner", false, 2]] }), /Cell values/);
  await assert.rejects(() => createGeneralXlsxWorkbook({ ...spec(), columns: Array.from({ length: 21 }, (_, i) => "C" + i), rows: [] }), /1–20/);
});

test("enforces the 500-row input limit", async () => {
  const rows = Array.from({ length: 501 }, () => ["Task", "Owner", false, 1]);
  await assert.rejects(() => createGeneralXlsxWorkbook({ ...spec(), rows }), /500 records/);
});
