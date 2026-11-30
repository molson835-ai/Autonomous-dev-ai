import test from "node:test";
import assert from "node:assert/strict";
import worker from "../products/first-100-revenue/cloudflare/src/index.mjs";

const assets = {
  async fetch(request) {
    return new Response(`static:${new URL(request.url).pathname}`, {
      headers: { "content-type": "text/plain" },
    });
  },
};

test("health endpoint is read-only and identifies prototype mode", async () => {
  const response = await worker.fetch(
    new Request("https://prototype.invalid/api/health"),
    { ASSETS: assets },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "first-100-revenue-app",
    status: "ok",
    mode: "prototype",
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("health endpoint rejects non-GET methods", async () => {
  const response = await worker.fetch(
    new Request("https://prototype.invalid/api/health", { method: "POST" }),
    { ASSETS: assets },
  );
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("unknown API paths fail closed without reaching static assets", async () => {
  const response = await worker.fetch(
    new Request("https://prototype.invalid/api/anything"),
    { ASSETS: assets },
  );
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("non-API requests use the static asset binding when configured", async () => {
  const response = await worker.fetch(
    new Request("https://prototype.invalid/"),
    { ASSETS: assets },
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "static:/");
});

test("root page works without a static asset binding for direct Worker deployment", async () => {
  const response = await worker.fetch(
    new Request("https://prototype.invalid/"),
    {},
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(await response.text(), /First \$100 project/);
});

test("unknown non-API paths fail closed without a static asset binding", async () => {
  const response = await worker.fetch(
    new Request("https://prototype.invalid/private-path"),
    {},
  );
  assert.equal(response.status, 404);
});
