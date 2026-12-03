const MAX_RECORDS = 500;
const MAX_COMPARISONS = 10;
const MAX_FIELD_NAME = 80;
const DANGEROUS_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const DECIMAL = /^(?:\\d+(?:\\.\\d*)?|\\.\\d+)$/;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isBlank = (value) => value === null || value === undefined || (typeof value === "string" && value.trim() === "");

function invalid(message) {
  return { status: "invalid_input", error: message };
}

function validateRows(rows, label) {
  if (!Array.isArray(rows) || rows.length > MAX_RECORDS) {
    return { error: label + " must be an array containing at most 500 rows." };
  }
  if (rows.length === 0) return { error: label + " must contain at least one row so its columns can be validated." };
  let columns;
  for (const [index, row] of rows.entries()) {
    if (!isRecord(row)) return { error: label + "[" + index + "] must be a plain object." };
    const keys = Object.keys(row).sort();
    if (keys.length === 0 || keys.length > 50 || keys.some((key) => !key || key.length > MAX_FIELD_NAME || DANGEROUS_KEYS.has(key))) {
      return { error: label + "[" + index + "] has an invalid column schema." };
    }
    if (columns && (keys.length !== columns.length || keys.some((key, position) => key !== columns[position]))) {
      return { error: label + " rows have inconsistent column schemas." };
    }
    columns ??= keys;
    for (const key of keys) {
      const value = row[key];
      if (value !== null && !["string", "number", "boolean"].includes(typeof value)) {
        return { error: label + "[" + index + "]." + key + " must be a scalar value." };
      }
      if (typeof value === "number" && !Number.isFinite(value)) {
        return { error: label + "[" + index + "]." + key + " must be finite." };
      }
      if (typeof value === "string" && value.length > 2_000) {
        return { error: label + "[" + index + "]." + key + " exceeds 2,000 characters." };
      }
    }
  }
  return { columns };
}

function parseNonNegativeDecimal(value) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function buildIndex(rows, source, identifierField, exceptions) {
  const byId = new Map();
  rows.forEach((row, index) => {
    const raw = row[identifierField];
    const id = typeof raw === "string" ? raw.trim() : "";
    if (!id) {
      exceptions.push({ type: "missing_identifier", source, row_number: index + 1 });
      return;
    }
    const indexes = byId.get(id) ?? [];
    indexes.push(index);
    byId.set(id, indexes);
  });
  for (const [id, indexes] of byId) {
    if (indexes.length > 1) {
      for (const index of indexes) {
        exceptions.push({ type: "duplicate_identifier", source, row_number: index + 1, identifier: id, duplicate_count: indexes.length });
      }
    }
  }
  return byId;
}

/**
 * Pure, deterministic reconciliation of two in-memory exports.
 * Identifiers are trimmed at their edges, remain case-sensitive, and are
 * never numerically coerced, so leading zeroes are preserved.
 */
export function reconcileInventory(input) {
  if (!isRecord(input)) return invalid("An input object is required.");
  const allowed = new Set(["expectedRecords", "countedRecords", "expectedIdentifierField", "countedIdentifierField", "comparisons"]);
  if (Object.keys(input).some((key) => !allowed.has(key))) return invalid("Unsupported input property.");

  const { expectedRecords, countedRecords, expectedIdentifierField, countedIdentifierField, comparisons } = input;
  const expected = validateRows(expectedRecords, "expectedRecords");
  if (expected.error) return invalid(expected.error);
  const counted = validateRows(countedRecords, "countedRecords");
  if (counted.error) return invalid(counted.error);

  for (const [field, label, columns] of [
    [expectedIdentifierField, "expectedIdentifierField", expected.columns],
    [countedIdentifierField, "countedIdentifierField", counted.columns],
  ]) {
    if (typeof field !== "string" || !field || field.length > MAX_FIELD_NAME || !columns.includes(field)) {
      return invalid(label + " must name an existing column.");
    }
  }
  if (!Array.isArray(comparisons) || comparisons.length < 1 || comparisons.length > MAX_COMPARISONS) {
    return invalid("comparisons must contain 1–10 field mappings.");
  }
  const names = new Set();
  for (const [index, comparison] of comparisons.entries()) {
    if (!isRecord(comparison) || Object.keys(comparison).some((key) => !["name", "expectedField", "countedField", "kind"].includes(key))) {
      return invalid("comparisons[" + index + "] has an invalid shape.");
    }
    const { name, expectedField, countedField, kind } = comparison;
    if (typeof name !== "string" || !name.trim() || name.length > MAX_FIELD_NAME || names.has(name)) {
      return invalid("comparisons[" + index + "].name must be unique and non-empty.");
    }
    if (typeof expectedField !== "string" || !expected.columns.includes(expectedField) ||
        typeof countedField !== "string" || !counted.columns.includes(countedField)) {
      return invalid("comparisons[" + index + "] must map existing columns on both exports.");
    }
    if (!["quantity", "cost"].includes(kind)) return invalid("comparisons[" + index + "].kind must be quantity or cost.");
    names.add(name);
  }

  const exceptions = [];
  const expectedIndex = buildIndex(expectedRecords, "expected", expectedIdentifierField, exceptions);
  const countedIndex = buildIndex(countedRecords, "counted", countedIdentifierField, exceptions);
  const matches = [];

  // A duplicate on one side also makes a unique row with the same identifier
  // on the other side ambiguous; surface that counterpart instead of silently
  // leaving it unmatched or selecting one duplicate.
  for (const [id, indexes] of expectedIndex) {
    const counterpart = countedIndex.get(id);
    if (indexes.length === 1 && counterpart?.length > 1) {
      exceptions.push({ type: "ambiguous_identifier", source: "expected", row_number: indexes[0] + 1, identifier: id, duplicate_source: "counted", duplicate_count: counterpart.length });
    }
  }
  for (const [id, indexes] of countedIndex) {
    const counterpart = expectedIndex.get(id);
    if (indexes.length === 1 && counterpart?.length > 1) {
      exceptions.push({ type: "ambiguous_identifier", source: "counted", row_number: indexes[0] + 1, identifier: id, duplicate_source: "expected", duplicate_count: counterpart.length });
    }
  }

  for (const [id, expectedIndexes] of expectedIndex) {
    const countedIndexes = countedIndex.get(id);
    if (expectedIndexes.length !== 1 || !countedIndexes || countedIndexes.length !== 1) continue;
    const expectedRowIndex = expectedIndexes[0];
    const countedRowIndex = countedIndexes[0];
    const expectedRow = expectedRecords[expectedRowIndex];
    const countedRow = countedRecords[countedRowIndex];
    const results = [];

    for (const comparison of comparisons) {
      const left = expectedRow[comparison.expectedField];
      const right = countedRow[comparison.countedField];
      if (isBlank(left) || isBlank(right)) {
        const missingSide = isBlank(left) && isBlank(right) ? "both" : isBlank(left) ? "expected" : "counted";
        const exception = {
          type: "missing_comparison_value",
          identifier: id,
          field: comparison.name,
          source: missingSide,
          expected_row_number: expectedRowIndex + 1,
          counted_row_number: countedRowIndex + 1,
        };
        exceptions.push(exception);
        results.push({ name: comparison.name, status: "missing", expected: left ?? null, counted: right ?? null });
        continue;
      }
      const expectedValue = parseNonNegativeDecimal(left);
      const countedValue = parseNonNegativeDecimal(right);
      if (expectedValue === null || countedValue === null) {
        const invalidSide = expectedValue === null && countedValue === null ? "both" : expectedValue === null ? "expected" : "counted";
        exceptions.push({
          type: "invalid_comparison_value",
          identifier: id,
          field: comparison.name,
          source: invalidSide,
          expected_row_number: expectedRowIndex + 1,
          counted_row_number: countedRowIndex + 1,
        });
        results.push({ name: comparison.name, status: "invalid", expected: left, counted: right });
        continue;
      }
      const difference = countedValue - expectedValue;
      if (difference !== 0) {
        exceptions.push({
          type: "value_mismatch",
          identifier: id,
          field: comparison.name,
          kind: comparison.kind,
          expected: expectedValue,
          counted: countedValue,
          difference,
          expected_row_number: expectedRowIndex + 1,
          counted_row_number: countedRowIndex + 1,
        });
      }
      results.push({ name: comparison.name, status: difference === 0 ? "equal" : "mismatch", expected: expectedValue, counted: countedValue, difference });
    }
    matches.push({
      identifier: id,
      expected_row_number: expectedRowIndex + 1,
      counted_row_number: countedRowIndex + 1,
      status: results.every((result) => result.status === "equal") ? "clean" : "exception",
      comparisons: results,
    });
  }

  for (const [id, indexes] of expectedIndex) {
    if (indexes.length === 1 && !countedIndex.has(id)) {
      exceptions.push({ type: "unmatched_expected", identifier: id, source: "expected", row_number: indexes[0] + 1 });
    }
  }
  for (const [id, indexes] of countedIndex) {
    if (indexes.length === 1 && !expectedIndex.has(id)) {
      exceptions.push({ type: "unmatched_counted", identifier: id, source: "counted", row_number: indexes[0] + 1 });
    }
  }

  const exceptionCounts = {};
  for (const exception of exceptions) exceptionCounts[exception.type] = (exceptionCounts[exception.type] ?? 0) + 1;
  return {
    status: "ok",
    expected_count: expectedRecords.length,
    counted_count: countedRecords.length,
    matched_identifier_count: matches.length,
    clean_match_count: matches.filter((match) => match.status === "clean").length,
    exception_count: exceptions.length,
    exception_counts: exceptionCounts,
    matches,
    exceptions,
    rules: {
      identifier_matching: "trimmed, case-sensitive exact string; no numeric or fuzzy matching",
      numeric_values: "non-negative decimal numbers only; blank is never treated as zero",
      duplicate_identifiers: "all duplicate rows are flagged and excluded from matching",
      source_data: "read-only; input rows are not modified",
    },
  };
}
