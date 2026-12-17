/**
 * Runtime-neutral product generator registrations.
 * Keep this metadata module free of Node-only generator imports so the
 * Cloudflare Worker can validate packages without bundling ExcelJS.
 */
export const PRODUCT_GENERATOR_REGISTRY = Object.freeze({
  "xlsx-general-table": Object.freeze([
    Object.freeze({ version: "1.0.0", formats: Object.freeze(["xlsx"]) }),
  ]),
  "xlsx-inventory-checker": Object.freeze([
    Object.freeze({ version: "1.0.0", formats: Object.freeze(["xlsx"]) }),
  ]),
});

export const PRODUCT_GENERATOR_IDS = Object.freeze({
  generalXlsx: "xlsx-general-table",
  inventoryXlsx: "xlsx-inventory-checker",\n  svgPosterCollection: "svg-poster-collection",
});

export const PRODUCT_GENERATOR_VERSIONS = Object.freeze({
  generalXlsx: "1.0.0",
  inventoryXlsx: "1.0.0",\n  svgPosterCollection: "1.0.0",
});
