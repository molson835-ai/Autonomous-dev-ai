const GENERATORS = Object.freeze({
  "xlsx-inventory-checker@1.0.0": Object.freeze({ filename: "inventory-discrepancy-report.xlsx", format: "xlsx", mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", maxBytes: 5 * 1024 * 1024 }),
  "xlsx-general-table@1.0.0": Object.freeze({ filename: "general-data-workbook.xlsx", format: "xlsx", mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", maxBytes: 5 * 1024 * 1024 }),
  "svg-poster-collection@1.0.0": Object.freeze({ filename: "original-kids-poster-collection.zip", format: "zip", mediaType: "application/zip", maxBytes: 8 * 1024 * 1024 }),
});

/**
 * Regenerate a stored draft or owner-review-ready product from its bounded
 * specification and verify the exact bytes against the immutable manifest.
 * Draft downloads are private owner previews, not publication approval.
 */
export async function prepareProductPackageDownload(pkg, generate) {
  if (!pkg || typeof pkg !== "object" || !pkg.product || typeof pkg.product !== "object") {
    return { ok: false, status: 400, error: "Invalid product package." };
  }
  const product = pkg.product;
  if (pkg.status !== "draft" && pkg.status !== "ready_for_owner_review") {
    return { ok: false, status: 409, error: "Only draft or owner-review-ready packages can be downloaded for private owner review." };
  }
  const contract = GENERATORS[product.generator_id + "@" + product.generator_version];
  if (!contract || product.format !== contract.format) {
    return { ok: false, status: 422, error: "The package does not use a supported registered product generator version." };
  }
  if (!product.specification || typeof product.specification !== "object" || Array.isArray(product.specification) ||
      !product.output || product.output.filename !== contract.filename ||
      product.output.generation_status !== "generated" ||
      product.output.media_type !== contract.mediaType ||
      typeof product.output.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(product.output.sha256)) {
    return { ok: false, status: 422, error: "The package output metadata is incomplete or invalid." };
  }
  if (typeof generate !== "function") {
    return { ok: false, status: 500, error: "The registered product generator is unavailable." };
  }
  let generated;
  try { generated = await generate(product.specification); }
  catch {
    return { ok: false, status: 422, error: "The product output could not be regenerated and independently verified." };
  }
  if (!generated || generated.filename !== contract.filename || generated.media_type !== contract.mediaType ||
      !Buffer.isBuffer(generated.bytes) || generated.bytes.length === 0 ||
      generated.bytes.length > contract.maxBytes || generated.verification?.valid !== true ||
      generated.sha256 !== product.output.sha256) {
    return { ok: false, status: 409, error: "Regenerated product did not match the verified package digest. Download blocked." };
  }
  return { ok: true, bytes: generated.bytes, filename: contract.filename, mediaType: contract.mediaType, sha256: generated.sha256 };
}

export const PRODUCT_PACKAGE_DOWNLOAD_CONTRACT = Object.freeze({
  supportedGenerators: Object.freeze(Object.keys(GENERATORS)),
  mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",\n  supportedFormats: Object.freeze(["xlsx", "zip"]),
  maxBytes: 8 * 1024 * 1024,
  downloadableStatuses: Object.freeze(["draft", "ready_for_owner_review"]),
});
