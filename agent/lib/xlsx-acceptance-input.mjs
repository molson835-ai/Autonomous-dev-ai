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
  return {
    ok: false,
    error: "invalid_xlsx_specification",
    details: parsed.error.issues.slice(0, 30).map(issue => ({
      path: issue.path.map(part => typeof part === "number" ? part : String(part)).join("."),
      code: issue.code,
      message: issue.message.slice(0, 240),
    })),
  };
}
