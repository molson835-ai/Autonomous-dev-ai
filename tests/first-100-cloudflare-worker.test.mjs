import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../products/first-100-revenue/cloudflare/src/index.mjs";
import {
  APP_HTML,
  RECONCILE_MODULE,
  SAMPLE_ACTIVE,
  SAMPLE_INVENTORY,
} from "../products/first-100-revenue/cloudflare/src/site-assets.mjs";

const assets = {
  async fetch(request) {
    return new Response(`static:${new URL(request.url).pathname}`, {
      headers: { "content-type": "text/plain" },
    });
  },
};

const request = (path, init) => new Request(`https://prototype.invalid${path}`, init);

test("health endpoint identifies local inventory audit mode", async () => {
  const response = await worker.fetch(request("/api/health"), { ASSETS: assets });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "first-100-revenue-app",
    status: "ok",
    mode: "local-inventory-audit",
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("health endpoint rejects non-GET methods", async () => {
  const response = await worker.fetch(request("/api/health", { method: "POST" }), { ASSETS: assets });
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("unknown API paths fail closed without reaching static assets", async () => {
  const response = await worker.fetch(request("/api/anything"), { ASSETS: assets });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("root redirects to the inventory audit app", async () => {
  const response = await worker.fetch(request("/"), {});
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://prototype.invalid/inventory-audit/");
});

test("inventory audit page is served without an asset binding", async () => {
  const response = await worker.fetch(request("/inventory-audit/"), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(await response.text(), /Listing &amp; Stock Check|Listing & Stock Check/);
  assert.match(response.headers.get("referrer-policy"), /no-referrer/);
});

test("browser reconciliation module and sample CSVs are served with correct types", async () => {
  const moduleResponse = await worker.fetch(request("/inventory-audit/reconcile.mjs"), {});
  assert.equal(moduleResponse.status, 200);
  assert.match(moduleResponse.headers.get("content-type"), /javascript/);
  assert.match(await moduleResponse.text(), /export function reconcileCsv/);

  const activeResponse = await worker.fetch(request("/inventory-audit/samples/sample-active-listings.csv"), {});
  assert.equal(activeResponse.status, 200);
  assert.match(activeResponse.headers.get("content-type"), /text\/csv/);
  assert.match(await activeResponse.text(), /A-100,Camping lantern,3/);

  const stockResponse = await worker.fetch(request("/inventory-audit/samples/sample-physical-inventory.csv"), {});
  assert.equal(stockResponse.status, 200);
  assert.match(stockResponse.headers.get("content-type"), /text\/csv/);
  assert.match(await stockResponse.text(), /D-400,Work gloves,5,Bin C3/);
});

test("non-GET application requests are rejected", async () => {
  const response = await worker.fetch(request("/inventory-audit/", { method: "POST" }), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
});

test("unknown non-API paths fail closed without an asset binding", async () => {
  const response = await worker.fetch(request("/unknown"), {});
  assert.equal(response.status, 404);
});

test("optional static asset binding remains available for unrelated configured assets", async () => {
  const response = await worker.fetch(request("/other-static-file"), { ASSETS: assets });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "static:/other-static-file");
});

test("Cloudflare bundled assets remain byte-for-byte aligned with the canonical product", () => {
  const canonicalHtml = readFileSync(new URL("../products/ebay-inventory-audit/index.html", import.meta.url), "utf8")
    .replaceAll("/products/ebay-inventory-audit/samples/", "/inventory-audit/samples/")
    .replace('import { reconcileCsv, issuesToCsv } from "./reconcile.mjs";', 'import { reconcileCsv, issuesToCsv } from "/inventory-audit/reconcile.mjs";')
    .replace('import { reconcileCsv, issuesToCsv } from "/products/ebay-inventory-audit/reconcile.mjs";', 'import { reconcileCsv, issuesToCsv } from "/inventory-audit/reconcile.mjs";');
  const canonicalModule = readFileSync(new URL("../products/ebay-inventory-audit/reconcile.mjs", import.meta.url), "utf8");
  const activeSample = readFileSync(new URL("../products/ebay-inventory-audit/samples/sample-active-listings.csv", import.meta.url), "utf8");
  const inventorySample = readFileSync(new URL("../products/ebay-inventory-audit/samples/sample-physical-inventory.csv", import.meta.url), "utf8");
  assert.equal(APP_HTML, canonicalHtml);
  assert.equal(RECONCILE_MODULE, canonicalModule);
  assert.equal(SAMPLE_ACTIVE, activeSample);
  assert.equal(SAMPLE_INVENTORY, inventorySample);
});
