/**
 * Runtime-neutral product generator registrations.
 * Keep this metadata module free of Node-only generator imports so the
 * Cloudflare Worker can validate packages without bundling ExcelJS.
 */
export const PRODUCT_GENERATOR_REGISTRY = Object.freeze({
  "xlsx-inventory-checker": Object.freeze([
    Object.freeze({ version: "1.0.0", formats: Object.freeze(["xlsx"]) }),
  ]),
});

export const PRODUCT_GENERATOR_IDS = Object.freeze({
  inventoryXlsx: "xlsx-inventory-checker",
});

export const PRODUCT_GENERATOR_VERSIONS = Object.freeze({
  inventoryXlsx: "1.0.0",
});
