import { createHash } from "node:crypto";
import { createInventoryWorkbook } from "./inventory-workbook-generator.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "./product-generator-registry.mjs";
import { validateProductPackage } from "./product-package-policy.mjs";

const GENERATOR_ID = "xlsx-inventory-checker";
const GENERATOR_VERSION = "1.0.0";
const MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CHECKER_ID = "xlsx-independent-checker";
const CHECKER_VERSION = "1.0.0";
const UNAVAILABLE_NEURON_NOTE =
  "unavailable: this package-creation tool has no trustworthy provider-side Neurons before/after meter; no actual Neurons usage is claimed.";

function failure(error, details = undefined) {
  return { ok: false, error, ...(details ? { details } : {}) };
}

/**
 * Generate a deterministic XLSX, derive verification/cost fields from trusted
 * runtime evidence, persist only its manifest, and verify exact Worker read-back.
 * The binary is deliberately not stored or returned by this operation.
 */
export async function createAndVerifyXlsxProductPackage({
  package: draftPackage,
  idempotencyKey,
  request,
  generate = createInventoryWorkbook,
}) {
  if (!draftPackage || typeof draftPackage !== "object" || Array.isArray(draftPackage) ||
      !draftPackage.product || typeof draftPackage.product !== "object" ||
      typeof request !== "function" ||
      typeof idempotencyKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return failure("invalid_product_package_request");
  }

  const product = draftPackage.product;
  if (product.format !== "xlsx" || product.generator_id !== GENERATOR_ID ||
      product.generator_version !== GENERATOR_VERSION) {
    return failure("unsupported_product_generator");
  }
  if (!product.specification || typeof product.specification !== "object" || Array.isArray(product.specification)) {
    return failure("invalid_product_package");
  }

  let generated;
  try {
    generated = await generate(product.specification);
  } catch {
    return failure("xlsx_generation_failed");
  }

  if (!generated || !Buffer.isBuffer(generated.bytes) ||
      generated.bytes.length === 0 || generated.bytes.length > 5 * 1024 * 1024 ||
      generated.filename !== "inventory-discrepancy-report.xlsx" ||
      generated.media_type !== MEDIA_TYPE ||
      generated.verification?.valid !== true ||
      !Array.isArray(generated.verification.sheet_names) ||
      JSON.stringify(generated.verification.sheet_names) !== JSON.stringify(["Summary", "Reconciliation", "Exceptions"])) {
    return failure("xlsx_independent_verification_failed");
  }

  const exactOutputDigest = createHash("sha256").update(generated.bytes).digest("hex");
  if (generated.sha256 !== exactOutputDigest) {
    return failure("xlsx_output_digest_mismatch");
  }

  const originalNotes = Array.isArray(draftPackage.cost?.notes)
    ? draftPackage.cost.notes.filter(note => typeof note === "string")
    : [];
  const costNotes = [...originalNotes.filter(note => note !== UNAVAILABLE_NEURON_NOTE), UNAVAILABLE_NEURON_NOTE];

  const candidate = {
    ...draftPackage,
    status: "draft",
    product: {
      ...product,
      output: {
        filename: generated.filename,
        media_type: MEDIA_TYPE,
        sha256: exactOutputDigest,
        generation_status: "generated",
      },
    },
    verification: {
      status: "passed",
      method: "The serialized XLSX bytes were reopened by the independent workbook verifier and checked against the reconciliation result.",
      independent_checker: CHECKER_ID,
      checker_version: CHECKER_VERSION,
      checks: [
        {
          name: "Serialized workbook structure and contents",
          result: "pass",
          details: "Verified the Summary, Reconciliation, and Exceptions worksheets, expected values, allowed formulas, and prohibited workbook features.",
        },
        {
          name: "Exact output SHA-256",
          result: "pass",
          details: "SHA-256 was recomputed from the exact generated XLSX bytes.",
        },
      ],
      limitations: [
        "Synthetic/internal verification does not establish customer demand, marketplace acceptance, or sales.",
        "The checker verifies this registered inventory workbook format only; it does not validate arbitrary spreadsheets.",
      ],
    },
    cost: {
      ...draftPackage.cost,
      neurons_before: null,
      neurons_after: null,
      neurons_used: null,
      other_free_quota_usage: [],
      paid_cost: "0",
      notes: costNotes,
    },
  };

  const validation = validateProductPackage(candidate, { generators: PRODUCT_GENERATOR_REGISTRY });
  if (!validation.valid) {
    return failure("invalid_product_package", validation.errors);
  }

  const expectedDigest = createHash("sha256").update(validation.canonicalJson).digest("hex");
  let created;
  try {
    created = await request("v1/product-packages", {
      method: "POST",
      body: { package: validation.package, idempotency_key: idempotencyKey },
    });
  } catch {
    return failure("product_package_storage_request_failed");
  }

  if (created?.stored !== true || created.package?.id !== validation.package.package_id ||
      created.package?.sha256 !== expectedDigest) {
    return failure("product_package_storage_response_invalid");
  }

  let readback;
  try {
    readback = await request("v1/product-packages/" + encodeURIComponent(validation.package.package_id));
  } catch {
    return failure("product_package_readback_failed");
  }

  const readbackValidation = validateProductPackage(readback?.package, { generators: PRODUCT_GENERATOR_REGISTRY });
  if (!readbackValidation.valid ||
      readbackValidation.canonicalJson !== validation.canonicalJson ||
      readback?.metadata?.id !== validation.package.package_id ||
      readback?.metadata?.sha256 !== expectedDigest) {
    return failure("product_package_readback_integrity_mismatch");
  }

  return {
    ok: true,
    package: readbackValidation.package,
    metadata: readback.metadata,
    readiness: validation.readiness,
    generation: {
      filename: generated.filename,
      media_type: MEDIA_TYPE,
      sha256: exactOutputDigest,
      verification: generated.verification,
    },
    persistence: {
      stored: true,
      duplicate: created.duplicate === true,
      read_back_and_verified: true,
      binary_persisted: false,
    },
  };
}
