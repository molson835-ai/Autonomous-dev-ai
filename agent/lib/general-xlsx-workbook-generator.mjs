import { createHash } from "node:crypto";
import ExcelJS from "exceljs";

const MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_COLUMNS = 20;
const MAX_TEXT = 4_000;

function validate(spec) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new TypeError("A workbook specification is required.");
  const allowed = new Set(["title", "description", "columns", "rows"]);
  if (Object.keys(spec).some(key => !allowed.has(key))) throw new TypeError("Unsupported workbook specification field.");
  if (typeof spec.title !== "string" || !spec.title.trim() || spec.title.length > 100) throw new TypeError("title must be 1–100 characters.");
  if (spec.description !== undefined && (typeof spec.description !== "string" || spec.description.length > 500)) throw new TypeError("description must be at most 500 characters.");
  if (!Array.isArray(spec.columns) || spec.columns.length < 1 || spec.columns.length > MAX_COLUMNS) throw new TypeError("columns must contain 1–20 headers.");
  const headers = spec.columns;
  if (headers.some(h => typeof h !== "string" || !h.trim() || h.length > 80) || new Set(headers).size !== headers.length) throw new TypeError("Column headers must be unique non-empty strings of at most 80 characters.");
  if (!Array.isArray(spec.rows) || spec.rows.length > MAX_ROWS) throw new TypeError("rows must contain at most 500 records.");
  for (const [index, row] of spec.rows.entries()) {
    if (!Array.isArray(row) || row.length !== headers.length) throw new TypeError("Every row must have exactly one value per column (row " + (index + 1) + ").");
    for (const value of row) {
      if (value === null || value === undefined || typeof value === "boolean") continue;
      if (typeof value === "number" && Number.isFinite(value)) continue;
      if (typeof value === "string" && value.length <= MAX_TEXT) continue;
      throw new TypeError("Cell values must be finite numbers, booleans, null, or strings up to 4,000 characters.");
    }
  }
  return { ...spec, description: spec.description ?? "" };
}

function normalizeZipTimestamps(input) {
  const bytes = Buffer.from(input);
  const minimum = 22;
  const start = Math.max(0, bytes.length - minimum - 0xffff);
  let end = -1;
  for (let offset = bytes.length - minimum; offset >= start; offset--) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) { end = offset; break; }
  }
  if (end < 0) throw new Error("Invalid XLSX ZIP directory.");
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  if (count === 0xffff || offset === 0xffffffff) throw new Error("ZIP64 workbooks are unsupported.");
  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid XLSX entry.");
    const name = bytes.readUInt16LE(offset + 28), extra = bytes.readUInt16LE(offset + 30), comment = bytes.readUInt16LE(offset + 32);
    const local = bytes.readUInt32LE(offset + 42);
    if (local + 30 > bytes.length || bytes.readUInt32LE(local) !== 0x04034b50) throw new Error("Invalid XLSX local entry.");
    bytes.writeUInt16LE(0, offset + 12); bytes.writeUInt16LE(0x0021, offset + 14);
    bytes.writeUInt16LE(0, local + 10); bytes.writeUInt16LE(0x0021, local + 12);
    offset += 46 + name + extra + comment;
  }
  return bytes;
}

/** Create a bounded general-purpose tabular workbook and independently inspect serialized bytes. */
export async function createGeneralXlsxWorkbook(input, options = {}) {
  const spec = validate(input);
  const ExcelJSImpl = options.ExcelJS ?? ExcelJS;
  const workbook = new ExcelJSImpl.Workbook();
  workbook.creator = "Eve";
  workbook.lastModifiedBy = "Eve";
  workbook.created = new Date("2000-01-01T00:00:00.000Z");
  workbook.modified = new Date("2000-01-01T00:00:00.000Z");
  workbook.title = spec.title;
  workbook.subject = "General-purpose structured data workbook";
  workbook.calcProperties.fullCalcOnLoad = true;

  const readme = workbook.addWorksheet("Read Me");
  readme.getCell("A1").value = spec.title;
  readme.getCell("A1").font = { bold: true, size: 16 };
  readme.getCell("A3").value = "Description";
  readme.getCell("B3").value = spec.description;
  readme.getCell("A5").value = "How to use";
  readme.getCell("B5").value = "Enter or replace values on the Data sheet. Keep the header row unchanged. Review formulas and totals independently before using this workbook for decisions.";
  readme.getColumn(1).width = 20;
  readme.getColumn(2).width = 100;
  readme.getCell("B3").alignment = { wrapText: true, vertical: "top" };
  readme.getCell("B5").alignment = { wrapText: true, vertical: "top" };

  const data = workbook.addWorksheet("Data");
  data.addRow(spec.columns);
  const header = data.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF243B53" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 24;
  data.views = [{ state: "frozen", ySplit: 1 }];
  data.autoFilter = { from: "A1", to: String.fromCharCode(64 + spec.columns.length) + Math.max(1, spec.rows.length + 1) };
  spec.rows.forEach(row => data.addRow(row));
  spec.columns.forEach((header, index) => { data.getColumn(index + 1).width = Math.min(36, Math.max(14, header.length + 3)); });

  const raw = await workbook.xlsx.writeBuffer();
  const bytes = normalizeZipTimestamps(raw);
  if (!bytes.length || bytes.length > MAX_BYTES) throw new RangeError("Generated workbook exceeds the 5 MiB output limit.");
  const reopened = new ExcelJSImpl.Workbook();
  await reopened.xlsx.load(bytes);
  const names = reopened.worksheets.map(sheet => sheet.name);
  const errors = [];
  if (JSON.stringify(names) !== JSON.stringify(["Read Me", "Data"])) errors.push("Unexpected worksheet names or order.");
  const checkReadme = reopened.getWorksheet("Read Me");
  const checkData = reopened.getWorksheet("Data");
  if (!checkReadme || checkReadme.getCell("A1").value !== spec.title || checkReadme.getCell("B3").value !== spec.description) errors.push("Read Me content mismatch.");
  if (!checkData || checkData.rowCount !== spec.rows.length + 1 || checkData.columnCount !== spec.columns.length) errors.push("Data dimensions mismatch.");
  if (checkData) {
    const actualHeaders = checkData.getRow(1).values.slice(1, spec.columns.length + 1);
    if (JSON.stringify(actualHeaders) !== JSON.stringify(spec.columns)) errors.push("Data headers mismatch.");
    spec.rows.forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
      const actual = checkData.getCell(rowIndex + 2, columnIndex + 1).value;
      if (actual !== (value ?? null)) errors.push("Data cell mismatch at row " + (rowIndex + 2) + ", column " + (columnIndex + 1) + ".");
    }));
  }
  for (const sheet of reopened.worksheets) {
    if (sheet.state !== "visible" || sheet.getImages().length) errors.push("Unexpected hidden sheet or embedded image.");
    sheet.eachRow(row => row.eachCell(cell => {
      const value = cell.value;
      if (value && typeof value === "object" && (value.hyperlink || value.richText || value.formula)) errors.push("Unexpected active cell content.");
    }));
  }
  if (errors.length) throw new Error("Independent XLSX verification failed: " + errors.join(" "));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    filename: "general-data-workbook.xlsx",
    media_type: MEDIA_TYPE,
    sha256,
    bytes,
    verification: { valid: true, sheet_names: names, rows_checked: spec.rows.length, columns_checked: spec.columns.length },
  };
}

export const GENERAL_XLSX_LIMITS = Object.freeze({ maxRows: MAX_ROWS, maxColumns: MAX_COLUMNS, maxCellText: MAX_TEXT, maxOutputBytes: MAX_BYTES });
