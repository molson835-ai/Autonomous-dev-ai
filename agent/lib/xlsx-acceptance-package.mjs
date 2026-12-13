const XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Build the canonical manifest envelope from the small, typed acceptance-test
 * input. Model-generated metadata is deliberately excluded: evidence,
 * marketplace policy, verification, and cost must not be invented.
 */
export function buildXlsxAcceptancePackage({
  packageId,
  productId,
  createdAt,
  specification,
}) {
  return {
    schema: "eve.product-package/v1",
    package_id: packageId,
    created_at: createdAt,
    status: "draft",
    opportunity: {
      niche: "Internal XLSX generator acceptance test",
      intended_user: "Repository owner reviewing the generated workbook",
      problem_statement: "Verify that synthetic expected and counted inventory records produce a usable discrepancy workbook.",
      feasibility_summary: "The registered xlsx-inventory-checker@1.0.0 generator operates on bounded synthetic records and is independently verified after serialization.",
      unknowns: [
        "No customer demand, marketplace acceptance, or sales are established by this internal test.",
        "Marketplace selection and policy review have not been performed.",
      ],
    },
    evidence: [],
    product: {
      product_id: productId,
      format: "xlsx",
      generator_id: "xlsx-inventory-checker",
      generator_version: "1.0.0",
      specification,
      output: {
        filename: "inventory-discrepancy-report.xlsx",
        media_type: XLSX_MEDIA_TYPE,
        sha256: null,
        generation_status: "not_generated",
      },
    },
    listing_draft: {
      target_marketplace: "undecided",
      title: "Inventory Discrepancy Checker — Internal Acceptance Test",
      description: "Internal synthetic-data acceptance-test workbook. Not a customer-ready listing.",
      tags: ["inventory", "internal-test", "spreadsheet"],
      suggested_price: {
        amount: "0",
        currency: "USD",
        rationale: "No price has been researched or approved; zero is a non-commercial placeholder.",
        status: "hypothesis_only",
      },
      usage_instructions: [
        "Open the Reconciliation worksheet to review matched identifiers and differences.",
        "Review the Exceptions worksheet before relying on any result.",
        "All records in this acceptance test are synthetic.",
      ],
      limitations: [
        "Internal acceptance test only; not approved for publication or sale.",
        "No customer demand or marketplace compliance has been established.",
      ],
    },
    platform_compliance: {
      platform: "undecided",
      checked_at: null,
      policy_sources: [],
      checks: [],
      overall: "unknown",
    },
    verification: {
      status: "not_run",
      method: "Pending generation and independent serialized-workbook verification.",
      independent_checker: "pending",
      checker_version: "0",
      checks: [],
      limitations: [],
    },
    cost: {
      recorded_at: createdAt,
      neurons_before: null,
      neurons_after: null,
      neurons_used: null,
      other_free_quota_usage: [],
      paid_cost: "0",
      notes: [
        "Neurons usage unavailable: this tool has no trustworthy provider-side before/after meter.",
      ],
    },
  };
}
