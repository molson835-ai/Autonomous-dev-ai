import { z } from "zod";

const scalar = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
const record = z.record(z.string(), scalar);

export const xlsxAcceptanceSpecificationSchema = z.object({
  title: z.string().min(1).max(100),
  expectedRecords: z.array(record).min(1).max(500),
  countedRecords: z.array(record).min(1).max(500),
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
  if (parsed.success) return { ok: true, specification: parsed.data };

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
