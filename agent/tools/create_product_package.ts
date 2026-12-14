import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { createAndVerifyXlsxProductPackage } from "../lib/product-package-creation.mjs";
import { isAuthorizedDigitalProductTask } from "../lib/product-workspace-write.mjs";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";
import { buildXlsxAcceptancePackage } from "../lib/xlsx-acceptance-package.mjs";
import { parseXlsxAcceptanceSpecification } from "../lib/xlsx-acceptance-input.mjs";

const tool = defineTool({
  deferred: true,
  description:
    "Create one internally verified XLSX acceptance-test package for an exact currently running task under Eve's server-approved digital-product goal. Inputs: task_id (UUID), package_id (UUID), product_id (UUID), idempotency_key (UUID), and specification. The specification contains title, expectedRecords, countedRecords, expectedIdentifierField, countedIdentifierField, and comparisons. Each expected/count record is a flat object of 1–12 scalar string/number/boolean/null fields; each record list is limited to 50, strings to 4,000 characters, keys to 100 characters, and the complete canonical specification to 48 KiB so it fits the manifest validator limits. Comparisons map existing fields and use kind quantity or cost. Use synthetic records only. If specification validation fails, the tool returns invalid_xlsx_specification with safe field paths; correct those paths before retrying. The tool constructs the complete canonical eve.product-package/v1 manifest itself; do not supply or invent evidence, marketplace policy, verification, or cost metadata. The task is re-read from the authenticated Worker and must have goal_id eve-digital-product-pipeline, scope_id eve_digital_product_pipeline, approved_scope exactly products/digital-products/, an allowed internal task type, running status, and mission_authorized=false. Only xlsx-inventory-checker@1.0.0 is supported. The tool generates the workbook in memory, independently reopens/verifies it, derives output and verification metadata, forces paid_cost to 0, records Neurons usage as unavailable rather than inventing it, stores only the bounded canonical draft manifest, then reads the exact package back and verifies canonical content and SHA-256. With no market evidence or marketplace review, the package correctly remains a draft. It does not persist or return workbook bytes; the verified owner downloads by regenerating from the saved specification. It cannot publish, contact customers, accept payments, fulfill orders, merge, or deploy. Do not include secrets or sensitive personal data.",
  inputSchema: z.object({
    task_id: z.string().uuid(),
    package_id: z.string().uuid(),
    product_id: z.string().uuid(),
    // Keep nested model data available to execute() for structured diagnostics.
    specification: z.unknown(),
    idempotency_key: z.string().uuid(),
  }).strict(),
  async execute(input) {
    const specification = parseXlsxAcceptanceSpecification(input.specification);
    if (!specification.ok) return specification;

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
    const packageDraft = buildXlsxAcceptancePackage({
      packageId: input.package_id,
      productId: input.product_id,
      createdAt: new Date().toISOString(),
      specification: specification.specification,
    });
    return createAndVerifyXlsxProductPackage({
      package: packageDraft,
      idempotencyKey: input.idempotency_key,
      request: memoryRequest,
    });
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
