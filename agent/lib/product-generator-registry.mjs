/**
 * Runtime-neutral product generator registrations.
 * Keep this metadata module free of Node-only generator imports so the
 * Cloudflare Worker can validate packages without bundling Node generators.
 */
export const PRODUCT_GENERATOR_REGISTRY = Object.freeze({
  "xlsx-general-table": Object.freeze([
    Object.freeze({ version: "1.0.0", formats: Object.freeze(["xlsx"]) }),
  ]),
  "xlsx-inventory-checker": Object.freeze([
    Object.freeze({ version: "1.0.0", formats: Object.freeze(["xlsx"]) }),
  ]),
  "svg-poster-collection": Object.freeze([
    Object.freeze({ version: "1.0.0", formats: Object.freeze(["zip"]) }),
  ]),
});

export const PRODUCT_GENERATOR_IDS = Object.freeze({
  generalXlsx: "xlsx-general-table",
  inventoryXlsx: "xlsx-inventory-checker",
  svgPosterCollection: "svg-poster-collection",
});

export const PRODUCT_GENERATOR_VERSIONS = Object.freeze({
  generalXlsx: "1.0.0",
  inventoryXlsx: "1.0.0",
  svgPosterCollection: "1.0.0",
});
