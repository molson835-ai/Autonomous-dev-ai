import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { createAndVerifyGeneralXlsxProductPackage, buildGeneralXlsxProductPackage } from "../lib/general-xlsx-product-package.mjs";
import { isAuthorizedDigitalProductTask } from "../lib/product-workspace-write.mjs";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";

const scalar = z.union([z.string().max(4_000), z.number().finite(), z.boolean(), z.null()]);
const specificationSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  columns: z.array(z.string().min(1).max(80)).min(1).max(20),
  rows: z.array(z.array(scalar).max(20)).max(50),
}).strict().superRefine((value, context) => {
  if (new Set(value.columns).size !== value.columns.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["columns"], message: "Column headers must be unique." });
  }
  value.rows.forEach((row, index) => {
    if (row.length !== value.columns.length) context.addIssue({
      code: z.ZodIssueCode.custom, path: ["rows", index], message: "Each row must contain exactly one value per column.",
    });
  });
});

const tool = defineTool({
  deferred: true,
  description:
    "Create one privately stored, independently verified general-purpose XLSX table package for an exact currently running task under Eve's server-approved digital-product goal. Inputs: task_id, package_id, product_id, idempotency_key (UUIDs), and specification {title, optional description, columns, rows}. Limits: 1–20 unique columns, at most 50 rows, each row exactly matches the column count, strings up to 4,000 characters, title up to 100 and description up to 500 characters. Cells are literal strings/numbers/booleans/null; formulas are not generated. The tool creates Read Me and Data sheets, reopens the serialized workbook, verifies every cell, stores only a bounded canonical draft manifest, then reads it back and verifies its canonical SHA-256. The workbook is regenerated for private owner download and must match its stored output SHA-256. A successful result already includes canonical Worker persistence, exact package read-back, and manifest SHA-256 verification; do not pass package_id to get_artifact, which retrieves only the separate HTML/CSV artifact store. Direct the owner to Product packages for private review/download. No evidence, marketplace review, demand, pricing, or sales are invented; the package remains a draft. Neurons usage is recorded as unavailable, not guessed. The task is re-read from the authenticated Worker and must satisfy the server-approved digital-product task policy. Does not publish, contact customers, accept payments, fulfill orders, merge, or deploy. Do not include secrets or sensitive personal data.",
  inputSchema: z.object({
    task_id: z.string().uuid(),
    package_id: z.string().uuid(),
    product_id: z.string().uuid(),
    idempotency_key: z.string().uuid(),
    specification: z.unknown(),
  }).strict(),
  async execute(input) {
    const parsed = specificationSchema.safeParse(input.specification);
    if (!parsed.success) {
      return {
        ok: false,
        error: "invalid_general_xlsx_specification",
        details: parsed.error.issues.slice(0, 30).map(issue => ({
          path: issue.path.map(part => typeof part === "number" ? part : String(part)).join("."),
          code: issue.code,
          message: issue.message.slice(0, 240),
        })),
      };
    }
    if (new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength > 48 * 1024) {
      return { ok: false, error: "invalid_general_xlsx_specification", details: [{ path: "specification", code: "too_big", message: "The canonical specification exceeds the 48 KiB manifest limit." }] };
    }

    let lookup;
    try {
      lookup = await memoryRequest<{ task?: Record<string, unknown> | null }>(
        "v1/tasks/" + encodeURIComponent(input.task_id),
      );
    } catch {
      return { ok: false, error: "digital_product_task_lookup_failed" };
    }
    if (!isAuthorizedDigitalProductTask(lookup?.task)) {
      return { ok: false, error: "active_digital_product_task_required" };
    }
    const packageDraft = buildGeneralXlsxProductPackage({
      packageId: input.package_id,
      productId: input.product_id,
      createdAt: new Date().toISOString(),
      specification: parsed.data,
    });
    return createAndVerifyGeneralXlsxProductPackage({
      package: packageDraft,
      idempotencyKey: input.idempotency_key,
      request: memoryRequest,
    });
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
