import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createSvgPosterCollectionZip } from "../agent/lib/svg-poster-collection-generator.mjs";
import { prepareProductPackageDownload } from "../apps/web/lib/product-package-download.mjs";

const specification = {
  title: "Little Wonder Club",
  subtitle: "A cheerful set of tiny friends for bright little spaces.",
  posters: [
    ["pebble-pal", "Pebble Pal", "Small things bring big joy.", "blob", "#FCE8D5", "#E8A77B", "#F2C66D", "curious"],
    ["cloud-cuddles", "Cloud Cuddles", "Float through your day.", "cloud", "#E6F1FA", "#A9CDE8", "#F7C8D8", "dreamy"],
    ["star-sprout", "Star Sprout", "You are made of wonder.", "star", "#F7E9F4", "#D7A7D0", "#F4C96B", "hopeful"],
    ["poppy-bloom", "Poppy Bloom", "Grow at your own pace.", "flower", "#E9F4E7", "#A7C99A", "#F3A6A0", "sunny"],
    ["mellow-mushroom", "Mellow Mushroom", "Take the soft path.", "mushroom", "#F7EEDC", "#C98F73", "#E6C36A", "gentle"],
  ].map(([slug, title, caption, shape, background, body, accent, mood]) => ({ slug, title, caption, shape, background, body, accent, mood })),
};

function localEntries(zip) {
  const names = [];
  let offset = 0;
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const nameLength = zip.readUInt16LE(offset + 26), extraLength = zip.readUInt16LE(offset + 28);
    const size = zip.readUInt32LE(offset + 22);
    names.push(zip.subarray(offset + 30, offset + 30 + nameLength).toString("utf8"));
    offset += 30 + nameLength + extraLength + size;
  }
  return names;
}

test("creates a deterministic ZIP with individual 18x24-inch SVG posters and a preview", () => {
  const first = createSvgPosterCollectionZip(specification);
  const second = createSvgPosterCollectionZip(specification);
  assert.equal(first.filename, "original-kids-poster-collection.zip");
  assert.equal(first.media_type, "application/zip");
  assert.equal(first.verification.valid, true);
  assert.equal(first.verification.poster_count, 5);
  assert.equal(first.sha256, createHash("sha256").update(first.bytes).digest("hex"));
  assert.equal(first.sha256, second.sha256);
  assert.equal(first.bytes.subarray(0, 4).readUInt32LE(0), 0x04034b50);
  const names = localEntries(first.bytes);
  assert.equal(names.length, 7);
  assert.ok(names.includes("posters/pebble-pal.svg"));
  assert.ok(names.includes("posters/mellow-mushroom.svg"));
  assert.ok(names.includes("collection-preview.svg"));
  assert.ok(names.includes("README.txt"));
});

test("rejects fewer than five posters and duplicate filenames", () => {
  assert.throws(() => createSvgPosterCollectionZip({ ...specification, posters: specification.posters.slice(0, 4) }));
  const duplicate = structuredClone(specification);
  duplicate.posters[1].slug = duplicate.posters[0].slug;
  assert.throws(() => createSvgPosterCollectionZip(duplicate));
});

test("owner download accepts only exact regenerated ZIP bytes matching the stored digest", async () => {
  const generated = createSvgPosterCollectionZip(specification);
  const pkg = {
    status: "draft",
    product: {
      format: "zip",
      generator_id: "svg-poster-collection",
      generator_version: "1.0.0",
      specification,
      output: {
        filename: generated.filename,
        media_type: generated.media_type,
        generation_status: "generated",
        sha256: generated.sha256,
      },
    },
  };
  const accepted = await prepareProductPackageDownload(pkg, createSvgPosterCollectionZip);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.filename, generated.filename);
  assert.equal(accepted.sha256, generated.sha256);
  const mismatch = await prepareProductPackageDownload(pkg, async () => ({ ...generated, sha256: "0".repeat(64) }));
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.status, 409);
});
