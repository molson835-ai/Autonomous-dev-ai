import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { createAndVerifyXlsxProductPackage } from "../lib/product-package-creation.mjs";
import { isAuthorizedDigitalProductTask } from "../lib/product-workspace-write.mjs";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
  description:
    "Create one verified XLSX product package for an exact currently running task under Eve's server-approved digital-product goal. Inputs are task_id (UUID), package (the COMPLETE canonical eve.product-package/v1 object described below), and idempotency_key (UUID). IMPORTANT: package is NOT a flat object with product_name, product_version, xlsxToolVersion, or package_meta. It MUST contain these exact top-level sections: schema, package_id, created_at, status, opportunity, evidence, product, listing_draft, platform_compliance, verification, cost. Set schema='eve.product-package/v1'; status='draft'; product MUST be an object containing product_id (UUID), format='xlsx', generator_id='xlsx-inventory-checker', generator_version='1.0.0', specification, and output. specification MUST contain title, expectedRecords, countedRecords, expectedIdentifierField, countedIdentifierField, and comparisons. output is an object with filename, media_type, sha256, generation_status; the tool overwrites output and verification from real generation, so use safe draft placeholders. Include the other complete canonical sections with valid fields: opportunity {niche,intended_user,problem_statement,feasibility_summary,unknowns}; evidence array of {evidence_id,url,retrieved_at,claim,claim_type,confidence,limitations}; listing_draft {target_marketplace,title,description,tags,suggested_price:{amount,currency,rationale,status:'hypothesis_only'},usage_instructions,limitations}; platform_compliance {platform,checked_at,policy_sources,checks,overall}; verification {status,method,independent_checker,checker_version,checks,limitations}; cost {recorded_at,neurons_before,neurons_after,neurons_used,other_free_quota_usage,paid_cost,notes}. Use synthetic, clearly labelled records for acceptance testing; do not invent market evidence or claim customer demand. The task is re-read from the authenticated Worker and must have goal_id eve-digital-product-pipeline, scope_id eve_digital_product_pipeline, approved_scope exactly products/digital-products/, an allowed internal task type, running status, and mission_authorized=false. Only xlsx-inventory-checker@1.0.0 is supported. The tool generates the workbook in memory, independently reopens/verifies it, derives output and verification metadata, forces paid_cost to 0, records Neurons usage as unavailable rather than inventing it, stores only the bounded package manifest, then reads the exact package back and verifies canonical content and SHA-256. It does not persist or return workbook bytes; the verified owner downloads by regenerating from the saved specification. It cannot publish, contact customers, accept payments, fulfill orders, merge, or deploy. Do not include secrets or sensitive personal data.",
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
