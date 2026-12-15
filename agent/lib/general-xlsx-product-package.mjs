import { createHash } from "node:crypto";
import { createGeneralXlsxWorkbook } from "./general-xlsx-workbook-generator.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "./product-generator-registry.mjs";
import { validateProductPackage } from "./product-package-policy.mjs";

const GENERATOR_ID = "xlsx-general-table";
const GENERATOR_VERSION = "1.0.0";
const MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const UNAVAILABLE_NEURON_NOTE = "unavailable: this package-creation tool has no trustworthy provider-side Neurons before/after meter; no actual Neurons usage is claimed.";

function failure(error, details = undefined) {
  return { ok: false, error, ...(details ? { details } : {}) };
}

/** Build a deliberately draft-only manifest for a general-purpose table workbook. */
export function buildGeneralXlsxProductPackage({ packageId, productId, createdAt, specification }) {
  return {
    schema: "eve.product-package/v1",
    package_id: packageId,
    created_at: createdAt,
    status: "draft",
    opportunity: {
      niche: "General-purpose structured spreadsheet",
      intended_user: "Owner reviewing or adapting a bounded tabular workbook",
      problem_statement: "Organize a supplied table of structured values in a reusable spreadsheet.",
      feasibility_summary: "A bounded XLSX generator creates a Read Me sheet and a Data sheet, then reopens and checks the serialized workbook.",
      unknowns: [
        "The intended customer, use case, and demand have not been independently researched.",
        "Marketplace selection, policy review, pricing, and customer usability have not been established.",
      ],
    },
    evidence: [],
    product: {
      product_id: productId,
      format: "xlsx",
      generator_id: GENERATOR_ID,
      generator_version: GENERATOR_VERSION,
      specification,
      output: {
        filename: "general-data-workbook.xlsx",
        media_type: MEDIA_TYPE,
        sha256: null,
        generation_status: "not_generated",
      },
    },
    listing_draft: {
      target_marketplace: "undecided",
      title: specification.title,
      description: specification.description || "General-purpose structured data workbook.",
      tags: ["spreadsheet", "data", "template"],
      suggested_price: {
        amount: "0",
        currency: "USD",
        rationale: "No marketplace or price research has been completed; zero is a non-commercial placeholder.",
        status: "hypothesis_only",
      },
      usage_instructions: [
        "Read the Read Me worksheet before editing.",
        "Enter or replace values on the Data worksheet while keeping the header row unchanged.",
        "Review formulas and totals independently before relying on the workbook for decisions.",
      ],
      limitations: [
        "This is a privately generated owner draft, not a customer-ready or marketplace-approved listing.",
        "The generator stores literal cell values only and does not establish formulas, business rules, or demand.",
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
      notes: [UNAVAILABLE_NEURON_NOTE],
    },
  };
}

/**
 * Generate and independently verify the XLSX, persist only the canonical draft
 * manifest, then verify exact Worker read-back and both manifest/output digests.
 */
export async function createAndVerifyGeneralXlsxProductPackage({
  package: draftPackage,
  idempotencyKey,
  request,
  generate = createGeneralXlsxWorkbook,
}) {
  if (!draftPackage || typeof draftPackage !== "object" || Array.isArray(draftPackage) ||
      draftPackage.product?.generator_id !== GENERATOR_ID ||
      draftPackage.product?.generator_version !== GENERATOR_VERSION ||
      draftPackage.product?.format !== "xlsx" ||
      typeof request !== "function" ||
      typeof idempotencyKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return failure("invalid_product_package_request");
  }
  if (!draftPackage.product.specification || typeof draftPackage.product.specification !== "object" || Array.isArray(draftPackage.product.specification)) {
    return failure("invalid_product_package");
  }
  // The canonical manifest validator caps every array at 50 items. Keep the
  // tool contract aligned so a workbook is never generated only to be rejected
  // later when its specification is persisted.
  if (!Array.isArray(draftPackage.product.specification.rows) || draftPackage.product.specification.rows.length > 50) {
    return failure("invalid_product_package", ["product.specification.rows must contain at most 50 rows to fit the canonical manifest limits."]);
  }

  let generated;
  try {
    generated = await generate(draftPackage.product.specification);
  } catch {
    return failure("xlsx_generation_failed");
  }
  if (!generated || !Buffer.isBuffer(generated.bytes) ||
      generated.bytes.length === 0 || generated.bytes.length > 5 * 1024 * 1024 ||
      generated.filename !== "general-data-workbook.xlsx" ||
      generated.media_type !== MEDIA_TYPE ||
      generated.verification?.valid !== true ||
      JSON.stringify(generated.verification.sheet_names) !== JSON.stringify(["Read Me", "Data"])) {
    return failure("xlsx_independent_verification_failed");
  }

  const outputDigest = createHash("sha256").update(generated.bytes).digest("hex");
  if (generated.sha256 !== outputDigest) return failure("xlsx_output_digest_mismatch");

  const candidate = {
    ...draftPackage,
    status: "draft",
    product: {
      ...draftPackage.product,
      output: { filename: generated.filename, media_type: MEDIA_TYPE, sha256: outputDigest, generation_status: "generated" },
    },
    verification: {
      status: "passed",
      method: "The serialized XLSX bytes were reopened with ExcelJS and checked against the supplied specification.",
      independent_checker: "xlsx-general-table-independent-checker",
      checker_version: "1.0.0",
      checks: [
        {
          name: "Serialized workbook structure and contents",
          result: "pass",
          details: "Verified the Read Me and Data worksheets, dimensions, headers, every supplied cell value, visible sheets, and absence of formulas, hyperlinks, rich text, and embedded images.",
        },
        {
          name: "Exact output SHA-256",
          result: "pass",
          details: "SHA-256 was recomputed from the exact generated XLSX bytes.",
        },
      ],
      limitations: [
        "Structural verification does not establish that the supplied data is accurate or that the workbook meets a customer's needs.",
        "No customer demand, marketplace acceptance, or sales are established.",
      ],
    },
    cost: {
      ...draftPackage.cost,
      recorded_at: draftPackage.created_at,
      neurons_before: null,
      neurons_after: null,
      neurons_used: null,
      other_free_quota_usage: [],
      paid_cost: "0",
      notes: [UNAVAILABLE_NEURON_NOTE],
    },
  };

  const validation = validateProductPackage(candidate, { generators: PRODUCT_GENERATOR_REGISTRY });
  if (!validation.valid) return failure("invalid_product_package", validation.errors);
  const manifestDigest = createHash("sha256").update(validation.canonicalJson).digest("hex");

  let created;
  try {
    created = await request("v1/product-packages", {
      method: "POST",
      body: { package: validation.package, idempotency_key: idempotencyKey },
    });
  } catch {
    return failure("product_package_storage_request_failed");
  }
  if (created?.stored !== true || created.package?.id !== validation.package.package_id || created.package?.sha256 !== manifestDigest) {
    return failure("product_package_storage_response_invalid");
  }

  let readback;
  try {
    readback = await request("v1/product-packages/" + encodeURIComponent(validation.package.package_id));
  } catch {
    return failure("product_package_readback_failed");
  }
  const readbackValidation = validateProductPackage(readback?.package, { generators: PRODUCT_GENERATOR_REGISTRY });
  if (!readbackValidation.valid || readbackValidation.canonicalJson !== validation.canonicalJson ||
      readback?.metadata?.id !== validation.package.package_id || readback?.metadata?.sha256 !== manifestDigest) {
    return failure("product_package_readback_integrity_mismatch");
  }

  return {
    ok: true,
    package: readbackValidation.package,
    metadata: readback.metadata,
    readiness: validation.readiness,
    generation: { filename: generated.filename, media_type: MEDIA_TYPE, sha256: outputDigest, verification: generated.verification },
    persistence: { stored: true, duplicate: created.duplicate === true, read_back_and_verified: true, binary_persisted: false },
  };
}
