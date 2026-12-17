import { createHash } from "node:crypto";
import { createSvgPosterCollectionZip } from "./svg-poster-collection-generator.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "./product-generator-registry.mjs";
import { validateProductPackage } from "./product-package-policy.mjs";

const GENERATOR_ID = "svg-poster-collection";
const GENERATOR_VERSION = "1.0.0";
const FILENAME = "original-kids-poster-collection.zip";
const MEDIA_TYPE = "application/zip";
const UNAVAILABLE_NEURON_NOTE = "unavailable: package creation has no trustworthy provider-side Neurons before/after meter; no actual Neurons usage is claimed.";

function failure(error, details) { return { ok: false, error, ...(details ? { details } : {}) }; }

export function buildSvgPosterCollectionPackage({ packageId, productId, createdAt, specification }) {
  return {
    schema: "eve.product-package/v1",
    package_id: packageId,
    created_at: createdAt,
    status: "draft",
    opportunity: {
      niche: "Original children's bedroom wall art",
      intended_user: "Parents and caregivers choosing cheerful bedroom or playroom decor",
      problem_statement: "Provide a cohesive set of playful, original character posters in a print-friendly vector format.",
      feasibility_summary: "A deterministic SVG scene generator creates individual 18x24-inch vector posters, a collection preview, and a verified ZIP using built-in runtime capabilities.",
      unknowns: [
        "Customer demand and willingness to pay have not been independently validated.",
        "Marketplace acceptance, print-provider color reproduction, and physical print quality require owner review.",
      ],
    },
    evidence: [],
    product: {
      product_id: productId,
      format: "zip",
      generator_id: GENERATOR_ID,
      generator_version: GENERATOR_VERSION,
      specification,
      output: {
        filename: FILENAME,
        media_type: MEDIA_TYPE,
        sha256: null,
        generation_status: "not_generated",
      },
    },
    listing_draft: {
      target_marketplace: "undecided",
      title: specification.title,
      description: specification.subtitle + " A coordinated collection of original, cheerful vector character posters for children's bedrooms and playrooms.",
      tags: ["kids wall art", "nursery decor", "playroom posters", "cute character art", "printable wall art", "vector poster"],
      suggested_price: {
        amount: "0",
        currency: "USD",
        rationale: "No marketplace or production-cost research has been completed; zero is a non-commercial placeholder.",
        status: "hypothesis_only",
      },
      usage_instructions: [
        "Unzip the archive and use each file in the posters folder as an individual 18x24-inch (3:4) vector print.",
        "Use collection-preview.svg as a contact sheet only.",
        "Ask the chosen print provider to confirm SVG acceptance or convert the vector files to its required print format before listing.",
      ],
      limitations: [
        "This is a privately generated owner draft, not a customer-ready or marketplace-approved listing.",
        "SVG vectors are resolution-independent, but physical print color, paper, and trim must be checked with the selected printer.",
        "The generated artwork uses a bounded original vector scene vocabulary; it is not photographic or raster AI imagery.",
        "No customer demand, marketplace acceptance, or sales are established.",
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
      method: "Pending generation and independent ZIP/SVG archive verification.",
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

export async function createAndVerifySvgPosterCollectionPackage({ package: draftPackage, idempotencyKey, request, generate = createSvgPosterCollectionZip }) {
  if (!draftPackage || typeof draftPackage !== "object" ||
      draftPackage.product?.generator_id !== GENERATOR_ID ||
      draftPackage.product?.generator_version !== GENERATOR_VERSION ||
      draftPackage.product?.format !== "zip" ||
      typeof request !== "function" ||
      typeof idempotencyKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return failure("invalid_product_package_request");
  }
  let generated;
  try { generated = await generate(draftPackage.product.specification); }
  catch (error) { return failure("poster_collection_generation_failed", [{ message: String(error?.message ?? "Generation failed.").slice(0, 240) }]); }
  if (!generated || !Buffer.isBuffer(generated.bytes) || generated.bytes.length === 0 ||
      generated.bytes.length > 8 * 1024 * 1024 || generated.filename !== FILENAME ||
      generated.media_type !== MEDIA_TYPE || generated.verification?.valid !== true) {
    return failure("poster_collection_independent_verification_failed");
  }
  const outputDigest = createHash("sha256").update(generated.bytes).digest("hex");
  if (generated.sha256 !== outputDigest) return failure("poster_collection_output_digest_mismatch");

  const candidate = {
    ...draftPackage,
    status: "draft",
    product: {
      ...draftPackage.product,
      output: { filename: FILENAME, media_type: MEDIA_TYPE, sha256: outputDigest, generation_status: "generated" },
    },
    verification: {
      status: "passed",
      method: "Generated the deterministic ZIP in memory; inspected its local headers, central directory, entry count, CRC-32 values, exact file set, SVG safety constraints, and SHA-256 over the exact archive bytes.",
      independent_checker: "svg-poster-zip-independent-checker",
      checker_version: "1.0.0",
      checks: [
        { name: "ZIP archive integrity", result: "pass", details: generated.verification.checks.join("; ") + "." },
        { name: "Individual poster files", result: "pass", details: generated.verification.poster_count + " original SVG posters, each 18x24 inches (3:4), plus collection preview and README." },
        { name: "Exact output SHA-256", result: "pass", details: "SHA-256 was recomputed from the exact generated ZIP bytes." },
      ],
      limitations: [
        "The archive is regenerated on owner download from the saved specification; binary ZIP bytes are not stored in the Durable Object.",
        "The vector scene generator does not produce raster PNG/JPEG files or prove physical print color fidelity.",
        "No customer demand, marketplace acceptance, or sales are established.",
      ],
    },
    cost: {
      ...draftPackage.cost,
      neurons_before: null,
      neurons_after: null,
      neurons_used: null,
      paid_cost: "0",
      notes: [UNAVAILABLE_NEURON_NOTE],
    },
  };
  const validation = validateProductPackage(candidate, { generators: PRODUCT_GENERATOR_REGISTRY });
  if (!validation.valid) return failure("invalid_product_package", validation.errors);
  const manifestDigest = createHash("sha256").update(validation.canonicalJson).digest("hex");
  let created;
  try {
    created = await request("v1/product-packages", { method: "POST", body: { package: validation.package, idempotency_key: idempotencyKey } });
  } catch { return failure("product_package_storage_request_failed"); }
  if (created?.stored !== true || created.package?.id !== validation.package.package_id || created.package?.sha256 !== manifestDigest) {
    return failure("product_package_storage_response_invalid");
  }
  let readback;
  try { readback = await request("v1/product-packages/" + encodeURIComponent(validation.package.package_id)); }
  catch { return failure("product_package_readback_failed"); }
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
    generation: {
      filename: generated.filename,
      media_type: generated.media_type,
      bytes: generated.bytes.length,
      sha256: outputDigest,
      verification: generated.verification,
    },
    persistence: { stored: true, duplicate: created.duplicate === true, read_back_and_verified: true, binary_persisted: false, regeneration_on_owner_download: true },
  };
}
