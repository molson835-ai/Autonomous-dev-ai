import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { createAndVerifyXlsxProductPackage } from "../lib/product-package-creation.mjs";
import { isAuthorizedDigitalProductTask } from "../lib/product-workspace-write.mjs";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
  description:
    "Create one verified XLSX product package for an exact currently running task under Eve's server-approved digital-product goal. Requires task_id, a complete eve.product-package/v1 manifest draft, and a UUID idempotency_key. The task is re-read from the authenticated Worker and must have goal_id eve-digital-product-pipeline, scope_id eve_digital_product_pipeline, approved_scope exactly products/digital-products/, an allowed internal task type, running status, and mission_authorized=false. Only xlsx-inventory-checker@1.0.0 is supported. The tool generates the workbook in memory, independently reopens/verifies it, derives output and verification metadata, forces paid_cost to 0, records Neurons usage as unavailable rather than inventing it, stores only the bounded package manifest, then reads the exact package back and verifies canonical content and SHA-256. It does not persist or return workbook bytes; the verified owner downloads by regenerating from the saved specification. It cannot publish, contact customers, accept payments, fulfill orders, merge, or deploy. Do not include secrets or sensitive personal data.",
  inputSchema: z.object({
    task_id: z.string().uuid(),
    package: z.record(z.string(), z.unknown()),
    idempotency_key: z.string().uuid(),
  }).strict(),
  async execute(input) {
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
    return createAndVerifyXlsxProductPackage({
      package: input.package,
      idempotencyKey: input.idempotency_key,
      request: memoryRequest,
    });
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
