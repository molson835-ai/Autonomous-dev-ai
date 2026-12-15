import test from "node:test";
import assert from "node:assert/strict";
import { prepareProductPackageDownload, PRODUCT_PACKAGE_DOWNLOAD_CONTRACT } from "../apps/web/lib/product-package-download.mjs";

const validPackage = () => ({
  status: "ready_for_owner_review",
  product: {
    format: "xlsx",
    generator_id: "xlsx-inventory-checker",
    generator_version: "1.0.0",
    specification: { expectedRecords: [], countedRecords: [] },
    output: {
      filename: "inventory-discrepancy-report.xlsx",
      generation_status: "generated",
      media_type: PRODUCT_PACKAGE_DOWNLOAD_CONTRACT.mediaType,
      sha256: "a".repeat(64),
    },
  },
});

const generated = (digest = "a".repeat(64)) => ({
  bytes: Buffer.from("verified workbook"),
  filename: "inventory-discrepancy-report.xlsx",
  media_type: PRODUCT_PACKAGE_DOWNLOAD_CONTRACT.mediaType,
  sha256: digest,
  verification: { valid: true },
});

const generalPackage = () => ({
  status: "draft",
  product: {
    format: "xlsx",
    generator_id: "xlsx-general-table",
    generator_version: "1.0.0",
    specification: { title: "Test", columns: ["A"], rows: [["literal"]] },
    output: {
      filename: "general-data-workbook.xlsx",
      generation_status: "generated",
      media_type: PRODUCT_PACKAGE_DOWNLOAD_CONTRACT.mediaType,
      sha256: "a".repeat(64),
    },
  },
});

test("allows the registered inventory XLSX package with an exact verified digest", async () => {
  const pkg = validPackage();
  const result = await prepareProductPackageDownload(pkg, async specification => {
    assert.equal(specification, pkg.product.specification);
    return generated();
  });
  assert.equal(result.ok, true);
  assert.equal(result.filename, "inventory-discrepancy-report.xlsx");
  assert.equal(result.sha256, "a".repeat(64));
  assert.equal(result.bytes.toString(), "verified workbook");
});

test("allows general-purpose XLSX draft previews with the exact registered filename and digest", async () => {
  const pkg = generalPackage();
  const result = await prepareProductPackageDownload(pkg, async specification => {
    assert.equal(specification, pkg.product.specification);
    return { ...generated(), filename: "general-data-workbook.xlsx" };
  });
  assert.equal(result.ok, true);
  assert.equal(result.filename, "general-data-workbook.xlsx");
  assert.equal(result.sha256, pkg.product.output.sha256);
});

test("allows generated draft packages for owner-only preview when the exact digest verifies", async () => {
  const pkg = validPackage();
  pkg.status = "draft";
  const result = await prepareProductPackageDownload(pkg, async () => generated());
  assert.equal(result.ok, true);
  assert.equal(result.sha256, pkg.product.output.sha256);
});

test("blocks blocked packages before invoking the generator", async () => {
  const pkg = validPackage();
  pkg.status = "blocked";
  let called = false;
  const result = await prepareProductPackageDownload(pkg, async () => { called = true; return generated(); });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(called, false);
});

test("rejects unregistered generator IDs, versions, and formats", async () => {
  for (const [key, value] of [["generator_id", "arbitrary"], ["generator_version", "2.0.0"], ["format", "pdf"]]) {
    const pkg = validPackage();
    pkg.product[key] = value;
    const result = await prepareProductPackageDownload(pkg, async () => generated());
    assert.equal(result.ok, false);
    assert.equal(result.status, 422);
  }
});

test("blocks digest mismatches, failed verification, and oversized outputs", async () => {
  const pkg = validPackage();
  assert.equal((await prepareProductPackageDownload(pkg, async () => generated("b".repeat(64)))).status, 409);
  assert.equal((await prepareProductPackageDownload(pkg, async () => ({ ...generated(), verification: { valid: false } }))).status, 409);
  assert.equal((await prepareProductPackageDownload(pkg, async () => ({ ...generated(), bytes: Buffer.alloc(5 * 1024 * 1024 + 1) }))).status, 409);
});

test("blocks wrong filenames and incomplete metadata", async () => {
  const pkg = validPackage();
  assert.equal((await prepareProductPackageDownload(pkg, async () => ({ ...generated(), filename: "wrong.xlsx" }))).status, 409);
  assert.equal((await prepareProductPackageDownload(pkg, async () => { throw new Error("private detail"); })).status, 422);
  delete pkg.product.output.sha256;
  assert.equal((await prepareProductPackageDownload(pkg, async () => generated())).status, 422);
});
