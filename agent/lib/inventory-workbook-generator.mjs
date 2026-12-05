import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { reconcileInventory } from "./inventory-reconciliation.mjs";

const MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
const DEFAULT_TITLE = "Inventory Discrepancy Report";
const SPEC_KEYS = new Set([
  "title",
  "expectedRecords",
  "countedRecords",
  "expectedIdentifierField",
  "countedIdentifierField",
  "comparisons",
]);

function assertSpecShape(spec) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw new TypeError("A spreadsheet specification object is required.");
  }
  for (const key of Object.keys(spec)) {
    if (!SPEC_KEYS.has(key)) throw new TypeError("Unsupported spreadsheet specification field: " + key);
  }
  if (spec.title !== undefined && (typeof spec.title !== "string" || !spec.title.trim() || spec.title.length > 100)) {
    throw new TypeError("title must be a non-empty string of at most 100 characters.");
  }
}


function normalizeZipTimestamps(input) {
  const bytes = Buffer.from(input);
  const minimumEndRecordLength = 22;
  const searchStart = Math.max(0, bytes.length - minimumEndRecordLength - 0xffff);
  let endRecord = -1;
  for (let offset = bytes.length - minimumEndRecordLength; offset >= searchStart; offset -= 1) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }
  if (endRecord < 0) throw new Error("Generated XLSX is missing its ZIP directory record.");

  const entryCount = bytes.readUInt16LE(endRecord + 10);
  const centralDirectoryOffset = bytes.readUInt32LE(endRecord + 16);
  if (entryCount === 0xffff || centralDirectoryOffset === 0xffffffff) {
    throw new Error("Generated XLSX uses an unsupported ZIP64 directory.");
  }

  let offset = centralDirectoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || bytes.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("Generated XLSX contains an invalid ZIP directory entry.");
    }
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const localHeaderOffset = bytes.readUInt32LE(offset + 42);
    if (localHeaderOffset + 30 > bytes.length || bytes.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error("Generated XLSX contains an invalid local ZIP entry.");
    }

    // ZIP stores timestamps at two-second precision. Fix both copies so identical
    // workbook content produces identical bytes and SHA-256 values across runs.
    bytes.writeUInt16LE(0, offset + 12);
    bytes.writeUInt16LE(0x0021, offset + 14);
    bytes.writeUInt16LE(0, localHeaderOffset + 10);
    bytes.writeUInt16LE(0x0021, localHeaderOffset + 12);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return bytes;
}

function columnLetter(index) {
  let value = index;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function styleHeader(worksheet) {
  const row = worksheet.getRow(1);
  row.height = 22;
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF243B53" } };
  row.alignment = { vertical: "middle", wrapText: true };
  row.eachCell((cell) => {
    cell.border = { bottom: { style: "thin", color: { argb: "FF9FB3C8" } } };
  });
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.properties.defaultRowHeight = 18;
}

function addSummary(workbook, title, reconciliation) {
  const sheet = workbook.addWorksheet("Summary");
  sheet.getCell("A1").value = title;
  sheet.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF243B53" } };
  sheet.getCell("A3").value = "Metric";
  sheet.getCell("B3").value = "Value";
  const rows = [
    ["Expected records", reconciliation.expected_count],
    ["Counted records", reconciliation.counted_count],
    ["Matched identifiers", reconciliation.matched_identifier_count],
    ["Clean matches", reconciliation.clean_match_count],
    ["Exceptions", reconciliation.exception_count],
  ];
  for (const row of rows) sheet.addRow(row);
  sheet.getRow(3).font = { bold: true };
  sheet.getRow(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEAF0F6" } };
  sheet.getColumn(1).width = 30;
  sheet.getColumn(2).width = 18;
  sheet.views = [{ state: "frozen", ySplit: 3 }];
  sheet.getCell("A10").value = "Generated deterministically from the supplied records. Review exceptions before relying on the report.";
  sheet.getCell("A10").alignment = { wrapText: true };
  sheet.mergeCells("A10:B10");
  return sheet;
}

function addReconciliation(workbook, spec, reconciliation) {
  const sheet = workbook.addWorksheet("Reconciliation");
  const headers = ["Identifier", "Status"];
  for (const comparison of spec.comparisons) {
    headers.push("Expected " + comparison.name, "Counted " + comparison.name, "Difference " + comparison.name);
  }
  sheet.addRow(headers);
  styleHeader(sheet);

  for (const match of reconciliation.matches) {
    const rowNumber = sheet.rowCount + 1;
    const values = [match.identifier, match.status];
    for (let index = 0; index < match.comparisons.length; index += 1) {
      const comparison = match.comparisons[index];
      const expectedColumn = 3 + index * 3;
      const countedColumn = expectedColumn + 1;
      const differenceColumn = expectedColumn + 2;
      values.push(comparison.expected, comparison.counted, null);
      if (comparison.status === "mismatch") {
        values[differenceColumn - 1] = {
          formula: columnLetter(countedColumn) + rowNumber + "-" + columnLetter(expectedColumn) + rowNumber,
          result: comparison.difference,
        };
      } else if (comparison.status === "equal") {
        // ExcelJS 4.4.0 does not round-trip a cached formula result of numeric zero.
        // Store exact zero as a numeric value; mismatches retain a formula + cached result.
        values[differenceColumn - 1] = 0;
      }
    }
    sheet.addRow(values);
  }

  sheet.getColumn(1).width = 24;
  sheet.getColumn(2).width = 16;
  for (let index = 0; index < spec.comparisons.length; index += 1) {
    const expectedColumn = 3 + index * 3;
    sheet.getColumn(expectedColumn).width = 18;
    sheet.getColumn(expectedColumn + 1).width = 18;
    sheet.getColumn(expectedColumn + 2).width = 20;
    for (let row = 2; row <= sheet.rowCount; row += 1) {
      sheet.getRow(row).getCell(expectedColumn + 2).numFmt =
        spec.comparisons[index].kind === "cost" ? '$#,##0.00;[Red]-$#,##0.00' : '#,##0.###;[Red]-#,##0.###';
    }
  }
  if (sheet.rowCount > 1) {
    sheet.autoFilter = { from: "A1", to: columnLetter(headers.length) + sheet.rowCount };
  }
  return sheet;
}

function addExceptions(workbook, reconciliation) {
  const sheet = workbook.addWorksheet("Exceptions");
  sheet.addRow([
    "Type",
    "Identifier",
    "Source",
    "Field",
    "Expected row",
    "Counted row",
    "Expected value",
    "Counted value",
    "Difference",
    "Details",
  ]);
  styleHeader(sheet);
  for (const exception of reconciliation.exceptions) {
    sheet.addRow([
      exception.type ?? "",
      exception.identifier ?? "",
      exception.source ?? "",
      exception.field ?? "",
      exception.expected_row_number ?? (exception.source === "expected" ? exception.row_number ?? "" : ""),
      exception.counted_row_number ?? (exception.source === "counted" ? exception.row_number ?? "" : ""),
      exception.expected ?? "",
      exception.counted ?? "",
      exception.difference ?? "",
      JSON.stringify(exception),
    ]);
  }
  [26, 24, 14, 20, 14, 14, 18, 18, 16, 72].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  if (sheet.rowCount > 1) sheet.autoFilter = { from: "A1", to: "J" + sheet.rowCount };
  return sheet;
}

function scalarValue(cell) {
  const value = cell.value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    if (Object.hasOwn(value, "formula")) return { formula: value.formula, result: value.result };
    if (Object.hasOwn(value, "text")) return value.text;
  }
  return value;
}

/**
 * Reopens the generated bytes and validates workbook structure, report values,
 * formula locations/results, visibility, and the absence of links or rich media.
 * This deliberately checks the serialized workbook, not the pre-serialization model.
 */
export async function verifyInventoryWorkbook(bytes, reconciliation, spec, options = {}) {
  const ExcelJSImpl = options.ExcelJS ?? ExcelJS;
  const errors = [];
  if (!(Buffer.isBuffer(bytes) || bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > MAX_OUTPUT_BYTES) {
    return { valid: false, errors: ["Workbook bytes must be a non-empty buffer no larger than 5 MiB."] };
  }

  try {
    const reopened = new ExcelJSImpl.Workbook();
    await reopened.xlsx.load(bytes);
    const expectedNames = ["Summary", "Reconciliation", "Exceptions"];
    const actualNames = reopened.worksheets.map((sheet) => sheet.name);
    if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
      errors.push("Workbook must contain exactly Summary, Reconciliation, and Exceptions sheets in that order.");
    }
    for (const sheet of reopened.worksheets) {
      if (sheet.state !== "visible") errors.push(sheet.name + " must be visible.");
      if (sheet.getImages().length > 0) errors.push(sheet.name + " must not contain embedded images.");
      sheet.columns.forEach((column) => {
        if (column.hidden) errors.push(sheet.name + " must not contain hidden columns.");
      });
      sheet.eachRow((row) => {
        if (row.hidden) errors.push(sheet.name + " must not contain hidden rows.");
        row.eachCell((cell) => {
          const value = cell.value;
          if (value && typeof value === "object" && (value.hyperlink || value.richText)) {
            errors.push(sheet.name + " must not contain hyperlinks or rich-text objects.");
          }
        });
      });
    }

    const summary = reopened.getWorksheet("Summary");
    const detail = reopened.getWorksheet("Reconciliation");
    const exceptions = reopened.getWorksheet("Exceptions");
    if (!summary || !detail || !exceptions) {
      errors.push("One or more required worksheets are missing.");
      return { valid: false, errors };
    }

    const expectedSummary = [
      ["Expected records", reconciliation.expected_count],
      ["Counted records", reconciliation.counted_count],
      ["Matched identifiers", reconciliation.matched_identifier_count],
      ["Clean matches", reconciliation.clean_match_count],
      ["Exceptions", reconciliation.exception_count],
    ];
    for (let index = 0; index < expectedSummary.length; index += 1) {
      const row = index + 4;
      if (summary.getCell(row, 1).value !== expectedSummary[index][0] ||
          summary.getCell(row, 2).value !== expectedSummary[index][1]) {
        errors.push("Summary metric mismatch at row " + row + ".");
      }
    }

    const expectedHeaders = ["Identifier", "Status"];
    for (const comparison of spec.comparisons) {
      expectedHeaders.push("Expected " + comparison.name, "Counted " + comparison.name, "Difference " + comparison.name);
    }
    const actualHeaders = detail.getRow(1).values.slice(1, expectedHeaders.length + 1);
    if (JSON.stringify(actualHeaders) !== JSON.stringify(expectedHeaders)) errors.push("Reconciliation headers do not match the specification.");
    if (detail.rowCount !== reconciliation.matches.length + 1) errors.push("Reconciliation row count does not match the engine output.");
    if (exceptions.rowCount !== reconciliation.exceptions.length + 1) errors.push("Exceptions row count does not match the engine output.");

    const allowedFormulaCells = new Set();
    reconciliation.matches.forEach((match, matchIndex) => {
      const rowNumber = matchIndex + 2;
      const row = detail.getRow(rowNumber);
      if (row.getCell(1).value !== match.identifier || row.getCell(2).value !== match.status) {
        errors.push("Reconciliation identity or status mismatch at row " + rowNumber + ".");
      }
      match.comparisons.forEach((comparison, comparisonIndex) => {
        const expectedColumn = 3 + comparisonIndex * 3;
        const countedColumn = expectedColumn + 1;
        const differenceColumn = expectedColumn + 2;
        if (scalarValue(row.getCell(expectedColumn)) !== comparison.expected ||
            scalarValue(row.getCell(countedColumn)) !== comparison.counted) {
          errors.push("Reconciliation values mismatch at row " + rowNumber + ".");
        }
        const cell = row.getCell(differenceColumn);
        if (comparison.status === "mismatch") {
          const expectedFormula = columnLetter(countedColumn) + rowNumber + "-" + columnLetter(expectedColumn) + rowNumber;
          const value = cell.value;
          if (!value || value.formula !== expectedFormula || value.result !== comparison.difference) {
            errors.push("Difference formula or cached result mismatch at row " + rowNumber + ": expected " + JSON.stringify({ formula: expectedFormula, result: comparison.difference }) + ", got " + JSON.stringify(value) + ".");
          }
          allowedFormulaCells.add("Reconciliation!" + cell.address);
        } else if (comparison.status === "equal") {
          if (cell.value !== 0) errors.push("Equal comparisons must store an exact numeric zero at row " + rowNumber + ".");
        } else if (cell.value !== null && cell.value !== undefined) {
          errors.push("Missing or invalid comparisons must not contain a difference formula.");
        }
      });
    });

    for (const sheet of reopened.worksheets) {
      sheet.eachRow((row) => row.eachCell((cell) => {
        const value = cell.value;
        if (value && typeof value === "object" && Object.hasOwn(value, "formula")) {
          if (!allowedFormulaCells.has(sheet.name + "!" + cell.address) || /\[|https?:/i.test(value.formula)) {
            errors.push("Workbook contains an unexpected or external formula at " + sheet.name + "!" + cell.address + ".");
          }
        }
      }));
    }

    const definedNames = reopened.definedNames?.model;
    if (Array.isArray(definedNames) && definedNames.length > 0) errors.push("Workbook must not contain defined names.");
    return { valid: errors.length === 0, errors, sheet_names: actualNames };
  } catch {
    return { valid: false, errors: ["Generated workbook could not be reopened and inspected."] };
  }
}

/**
 * Builds a bounded, deterministic XLSX report in memory.
 * It never persists, uploads, publishes, or transmits workbook bytes.
 */
export async function createInventoryWorkbook(spec, options = {}) {
  assertSpecShape(spec);
  const reconciliationInput = {
    expectedRecords: spec.expectedRecords,
    countedRecords: spec.countedRecords,
    expectedIdentifierField: spec.expectedIdentifierField,
    countedIdentifierField: spec.countedIdentifierField,
    comparisons: spec.comparisons,
  };
  const reconciliation = reconcileInventory(reconciliationInput);
  if (reconciliation.status !== "ok") {
    throw new TypeError("Invalid inventory workbook specification: " + reconciliation.error);
  }

  const ExcelJSImpl = options.ExcelJS ?? ExcelJS;
  const workbook = new ExcelJSImpl.Workbook();
  workbook.creator = "Eve";
  workbook.lastModifiedBy = "Eve";
  workbook.created = new Date("2000-01-01T00:00:00.000Z");
  workbook.modified = new Date("2000-01-01T00:00:00.000Z");
  workbook.subject = "Deterministic inventory discrepancy report";
  workbook.title = spec.title?.trim() || DEFAULT_TITLE;
  workbook.company = "Eve";
  workbook.calcProperties.fullCalcOnLoad = true;
  workbook.calcProperties.forceFullCalc = true;

  addSummary(workbook, workbook.title, reconciliation);
  addReconciliation(workbook, spec, reconciliation);
  addExceptions(workbook, reconciliation);

  const generated = await workbook.xlsx.writeBuffer();
  const bytes = normalizeZipTimestamps(generated);
  if (bytes.length === 0 || bytes.length > MAX_OUTPUT_BYTES) {
    throw new RangeError("Generated workbook must be non-empty and no larger than 5 MiB.");
  }

  const verification = await verifyInventoryWorkbook(bytes, reconciliation, spec, options);
  if (!verification.valid) {
    throw new Error("Generated workbook failed independent verification: " + verification.errors.join("; "));
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    filename: "inventory-discrepancy-report.xlsx",
    media_type: MEDIA_TYPE,
    sha256,
    bytes,
    verification,
    reconciliation,
  };
}

export const INVENTORY_WORKBOOK_LIMITS = Object.freeze({
  maxRecordsPerSide: 500,
  maxOutputBytes: MAX_OUTPUT_BYTES,
  maxComparisons: 10,
  mediaType: MEDIA_TYPE,
});
