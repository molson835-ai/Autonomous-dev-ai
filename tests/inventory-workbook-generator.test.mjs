import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  createInventoryWorkbook,
  verifyInventoryWorkbook,
  INVENTORY_WORKBOOK_LIMITS,
} from "../agent/lib/inventory-workbook-generator.mjs";

const spec = (overrides = {}) => ({
  title: "Synthetic inventory test",
  expectedRecords: [
    { sku: "00123", expected_qty: "5", expected_cost: "2.50" },
    { sku: "A-2", expected_qty: "2", expected_cost: "1.00" },
    { sku: "A-3", expected_qty: "", expected_cost: "3.00" },
  ],
  countedRecords: [
    { item_code: "00123", on_hand: "3", unit_cost: "2.75" },
    { item_code: "A-2", on_hand: "2", unit_cost: "1.00" },
    { item_code: "A-3", on_hand: "1", unit_cost: "3.00" },
  ],
  expectedIdentifierField: "sku",
  countedIdentifierField: "item_code",
  comparisons: [
    { name: "quantity", expectedField: "expected_qty", countedField: "on_hand", kind: "quantity" },
    { name: "unit cost", expectedField: "expected_cost", countedField: "unit_cost", kind: "cost" },
  ],
  ...overrides,
});

test("creates and independently reopens a valid three-sheet XLSX report", async () => {
  const first = await createInventoryWorkbook(spec());
  const second = await createInventoryWorkbook(spec());
  assert.equal(first.media_type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(first.filename, "inventory-discrepancy-report.xlsx");
  assert.match(first.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Buffer.isBuffer(first.bytes));
  assert.equal(first.verification.valid, true);
  assert.deepEqual(first.verification.sheet_names, ["Summary", "Reconciliation", "Exceptions"]);
  const secondWorkbook = new ExcelJS.Workbook();
  await secondWorkbook.xlsx.load(second.bytes);
  const snapshot = (book) => book.worksheets.map((sheet) => ({
    name: sheet.name,
    rows: Array.from({ length: sheet.rowCount }, (_, rowIndex) =>
      sheet.getRow(rowIndex + 1).values.slice(1).map((value) =>
        value && typeof value === "object" && Object.hasOwn(value, "formula")
          ? { formula: value.formula, result: value.result }
          : value,
      ),
    ),
  }));
  assert.deepEqual(snapshot(workbook), snapshot(secondWorkbook));

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(first.bytes);
  const summary = workbook.getWorksheet("Summary");
  assert.equal(summary.getCell("A4").value, "Expected records");
  assert.equal(summary.getCell("B4").value, 3);
  assert.equal(summary.getCell("B6").value, 3);
  assert.equal(summary.getCell("B8").value, 3);

  const detail = workbook.getWorksheet("Reconciliation");
  assert.equal(detail.getCell("A2").value, "00123");
  assert.equal(detail.getCell("C2").value, 5);
  assert.equal(detail.getCell("D2").value, 3);
  assert.deepEqual(detail.getCell("E2").value, { formula: "D2-C2", result: -2 });
  assert.deepEqual(detail.getCell("H2").value, { formula: "G2-F2", result: 0.25 });
  assert.equal(detail.getCell("E3").value, 0);
  assert.equal(detail.getCell("H3").value, 0);
  assert.equal(detail.getCell("E4").value, null);
  assert.equal(detail.getCell("H4").value, 0);

  const exceptions = workbook.getWorksheet("Exceptions");
  assert.equal(exceptions.getRow(1).getCell(1).value, "Type");
  const exceptionTypes = Array.from({ length: exceptions.rowCount - 1 }, (_, index) => exceptions.getCell(index + 2, 1).value);
  assert.ok(exceptionTypes.includes("missing_comparison_value"));
});

test("keeps formula-looking user strings as text and does not create external links", async () => {
  const value = spec({
    expectedRecords: [{ sku: "=HYPERLINK(\"https://bad.example\",\"click\")", expected_qty: 1, expected_cost: 2 }],
    countedRecords: [{ item_code: "=HYPERLINK(\"https://bad.example\",\"click\")", on_hand: 1, unit_cost: 2 }],
  });
  const result = await createInventoryWorkbook(value);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(result.bytes);
  const cell = workbook.getWorksheet("Reconciliation").getCell("A2");
  assert.equal(cell.value, '=HYPERLINK("https://bad.example","click")');
  assert.equal(typeof cell.value, "string");
  assert.equal(workbook.worksheets.length, 3);
  assert.ok(workbook.worksheets.every((sheet) => sheet.state === "visible"));
  assert.ok(workbook.worksheets.every((sheet) => sheet.getImages().length === 0));
  assert.equal(workbook.definedNames?.model?.length ?? 0, 0);
});

test("reports duplicate, unmatched, and invalid values without dropping exception rows", async () => {
  const value = spec({
    expectedRecords: [
      { sku: "DUP", expected_qty: 1, expected_cost: 2 },
      { sku: "DUP", expected_qty: 2, expected_cost: 2 },
      { sku: "EXPECTED-ONLY", expected_qty: 1, expected_cost: 2 },
    ],
    countedRecords: [
      { item_code: "DUP", on_hand: 1, unit_cost: 2 },
      { item_code: "COUNTED-ONLY", on_hand: "bad", unit_cost: 2 },
    ],
  });
  const result = await createInventoryWorkbook(value);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(result.bytes);
  const exceptionSheet = workbook.getWorksheet("Exceptions");
  assert.equal(exceptionSheet.rowCount, result.reconciliation.exceptions.length + 1);
  const types = Array.from({ length: exceptionSheet.rowCount - 1 }, (_, index) => exceptionSheet.getCell(index + 2, 1).value);
  assert.ok(types.includes("duplicate_identifier"));
  assert.ok(types.includes("ambiguous_identifier"));
  assert.ok(types.includes("unmatched_expected"));
  assert.ok(types.includes("unmatched_counted"));
});

test("rejects malformed specs and invalid reconciliation input", async () => {
  await assert.rejects(() => createInventoryWorkbook(null), /specification object/);
  await assert.rejects(() => createInventoryWorkbook(spec({ unknown: true })), /Unsupported/);
  await assert.rejects(() => createInventoryWorkbook(spec({ expectedRecords: [] })), /Invalid inventory workbook specification/);
  await assert.rejects(() => createInventoryWorkbook(spec({ comparisons: [] })), /Invalid inventory workbook specification/);
});

test("verifier fails closed for corrupt bytes and enforces the documented output limit", async () => {
  const result = await createInventoryWorkbook(spec());
  const corrupt = await verifyInventoryWorkbook(Buffer.from("not an xlsx"), result.reconciliation, spec());
  assert.equal(corrupt.valid, false);
  assert.ok(corrupt.errors.length > 0);
  const oversized = await verifyInventoryWorkbook(Buffer.alloc(INVENTORY_WORKBOOK_LIMITS.maxOutputBytes + 1), result.reconciliation, spec());
  assert.equal(oversized.valid, false);
  assert.match(oversized.errors[0], /5 MiB/);
});
