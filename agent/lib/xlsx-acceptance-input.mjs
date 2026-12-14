import { z } from "zod";

const MAX_RECORDS = 50;
const MAX_RECORD_FIELDS = 12;
const MAX_SPECIFICATION_BYTES = 48 * 1024;
const scalar = z.union([z.string().max(4_000), z.number().finite(), z.boolean(), z.null()]);
const record = z.record(z.string().max(100), scalar).refine(
  value => Object.keys(value).length >= 1 && Object.keys(value).length <= MAX_RECORD_FIELDS,
  `Each record must contain between 1 and ${MAX_RECORD_FIELDS} fields.`,
);

export const xlsxAcceptanceSpecificationSchema = z.object({
  title: z.string().min(1).max(100),
  expectedRecords: z.array(record).min(1).max(MAX_RECORDS),
  countedRecords: z.array(record).min(1).max(MAX_RECORDS),
  expectedIdentifierField: z.string().min(1).max(80),
  countedIdentifierField: z.string().min(1).max(80),
  comparisons: z.array(z.object({
    name: z.string().min(1).max(80),
    expectedField: z.string().min(1).max(80),
    countedField: z.string().min(1).max(80),
    kind: z.enum(["quantity", "cost"]),
  }).strict()).min(1).max(10),
}).strict();

/**
 * Validate nested model-supplied workbook data inside execute(), so a rejected
 * specification returns safe, actionable paths instead of an opaque tool-call
 * schema failure. Never include submitted values in diagnostics.
 */
export function parseXlsxAcceptanceSpecification(value) {
  const parsed = xlsxAcceptanceSpecificationSchema.safeParse(value);
  if (parsed.success) {
    const bytes = new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength;
    if (bytes > MAX_SPECIFICATION_BYTES) {
      return {
        ok: false,
        error: "invalid_xlsx_specification",
        details: [{
          path: "specification",
          code: "too_big",
          message: "The canonical specification exceeds the 48 KiB manifest-safe limit.",
        }],
      };
    }
    return { ok: true, specification: parsed.data };
  }

  const details = [];
  for (const issue of parsed.error.issues) {
    // Zod reports strict-object unknown keys at the containing object's path.
    // Expand each key so callers receive the exact rejected field path.
    const paths = issue.code === "unrecognized_keys" && Array.isArray(issue.keys)
      ? issue.keys.map(key => [...issue.path, key])
      : [issue.path];
    for (const pathParts of paths) {
      if (details.length >= 30) break;
      details.push({
        path: pathParts.map(part => typeof part === "number" ? part : String(part)).join("."),
        code: issue.code,
        message: issue.message.slice(0, 240),
      });
    }
    if (details.length >= 30) break;
  }
  return { ok: false, error: "invalid_xlsx_specification", details };
}
