import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  buildSvgPosterCollectionPackage,
  createAndVerifySvgPosterCollectionPackage,
} from "../agent/lib/svg-poster-collection-package.mjs";
import { validateProductPackage } from "../agent/lib/product-package-policy.mjs";
import { PRODUCT_GENERATOR_REGISTRY } from "../agent/lib/product-generator-registry.mjs";

const ids = {
  packageId: "f4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  productId: "a4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
  idempotencyKey: "b4f7f92b-3f11-4d9b-9d1b-11f48e8b2b6a",
};
const specification = {
  title: "Little Wonder Club",
  subtitle: "Original cheerful characters for bright little spaces.",
  posters: [
    { slug: "pebble-pal", title: "Pebble Pal", caption: "Small things bring big joy.", shape: "blob", background: "#FCE8D5", body: "#E8A77B", accent: "#F2C66D", mood: "curious" },
    { slug: "cloud-cuddles", title: "Cloud Cuddles", caption: "Float through your day.", shape: "cloud", background: "#E6F1FA", body: "#A9CDE8", accent: "#F7C8D8", mood: "dreamy" },
    { slug: "star-sprout", title: "Star Sprout", caption: "You are made of wonder.", shape: "star", background: "#F7E9F4", body: "#D7A7D0", accent: "#F4C96B", mood: "hopeful" },
    { slug: "poppy-bloom", title: "Poppy Bloom", caption: "Grow at your own pace.", shape: "flower", background: "#E9F4E7", body: "#A7C99A", accent: "#F3A6A0", mood: "sunny" },
    { slug: "mellow-mushroom", title: "Mellow Mushroom", caption: "Take the soft path.", shape: "mushroom", background: "#F7EEDC", body: "#C98F73", accent: "#E6C36A", mood: "gentle" },
  ],
};
function storeRequest() {
  const records = new Map();
  const request = async (path, init = {}) => {
    if (path === "v1/product-packages" && init.method === "POST") {
      const value = init.body.package;
      const checked = validateProductPackage(value, { generators: PRODUCT_GENERATOR_REGISTRY });
      assert.equal(checked.valid, true, checked.errors?.join("\n"));
      const sha256 = createHash("sha256").update(checked.canonicalJson).digest("hex");
      records.set(value.package_id, { package: checked.package, metadata: { id: value.package_id, sha256 } });
      return { stored: true, duplicate: false, package: { id: value.package_id, sha256 } };
    }
    return records.get(decodeURIComponent(path.slice("v1/product-packages/".length)));
  };
  return request;
}

test("builds, validates, persists, and reads back a draft poster ZIP package", async () => {
  const request = storeRequest();
  const draft = buildSvgPosterCollectionPackage({ ...ids, createdAt: "2026-12-16T12:00:00Z", specification });
  const result = await createAndVerifySvgPosterCollectionPackage({ package: draft, idempotencyKey: ids.idempotencyKey, request });
  assert.equal(result.ok, true);
  assert.equal(result.package.status, "draft");
  assert.equal(result.package.product.generator_id, "svg-poster-collection");
  assert.equal(result.package.product.format, "zip");
  assert.equal(result.package.product.output.filename, "original-poster-artwork.zip");
  assert.match(result.generation.sha256, /^[a-f0-9]{64}$/);
  assert.equal(result.generation.verification.poster_count, 5);
  assert.equal(result.persistence.read_back_and_verified, true);
  assert.equal(result.persistence.binary_persisted, false);
  assert.equal(result.package.cost.paid_cost, "0");
  assert.equal(result.package.cost.neurons_used, null);
});

test("does not persist when independent ZIP generation fails", async () => {
  let called = false;
  const draft = buildSvgPosterCollectionPackage({ ...ids, createdAt: "2026-12-16T12:00:00Z", specification });
  const result = await createAndVerifySvgPosterCollectionPackage({
    package: draft,
    idempotencyKey: ids.idempotencyKey,
    request: async () => { called = true; throw new Error("storage must not run"); },
    generate: async () => ({ filename: "original-poster-artwork.zip", media_type: "application/zip", bytes: Buffer.from("bad"), sha256: "0".repeat(64), verification: { valid: false } }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "poster_collection_independent_verification_failed");
  assert.equal(called, false);
});


test("supports one original poster as a private downloadable artwork package", async () => {
  const request = storeRequest();
  const single = { title: "Squishy Friends", subtitle: "A cheerful original character poster.", posters: [specification.posters[0]] };
  const draft = buildSvgPosterCollectionPackage({ ...ids, createdAt: "2026-12-18T12:00:00Z", specification: single });
  const result = await createAndVerifySvgPosterCollectionPackage({ package: draft, idempotencyKey: ids.idempotencyKey, request });
  assert.equal(result.ok, true);
  assert.equal(result.generation.filename, "original-poster-artwork.zip");
  assert.equal(result.generation.verification.poster_count, 1);
  assert.equal(result.persistence.read_back_and_verified, true);
});
