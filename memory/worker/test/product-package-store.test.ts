import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const token = "local-vitest-only-token";
const endpoint = "https://package-store-test.invalid";
const ownerToken = "local-vitest-only-owner-token";
const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test artifact</title></head><body><main><h1>Reusable report</h1></main></body></html>';

function request(path: string, init: RequestInit = {}, credential = token) {
  if (credential === ownerToken) {
    vi.stubGlobal("fetch", vi.fn(async (input) => {
      if (String(input).includes("/applications/local-owner-oauth-app/token")) return Response.json({ app: { client_id: "local-owner-oauth-app" } });
      return Response.json({ id: 12345678, login: "renamed-owner-login" });
    }));
  } else if (credential === token) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unauthorized", { status: 401 })));
  }
  return exports.default.fetch(new Request(new URL(path, endpoint), {
    ...init,
    headers: {
      authorization: "Bearer " + credential,
      ...(init.body ? { "content-type": "application/json" } : {}),
      "cf-connecting-ip": credential === token ? "203.0.113.12" : "203.0.113.13",
      ...init.headers,
    },
  }));
}

function packageFixture() {
  return {
    schema: "eve.product-package/v1",
    package_id: crypto.randomUUID(),
    created_at: "2026-12-02T12:00:00Z",
    status: "draft",
    opportunity: {
      niche: "Small inventory sellers",
      intended_user: "Independent sellers",
      problem_statement: "Compare expected and counted stock.",
      feasibility_summary: "A deterministic workbook can flag quantity differences.",
      unknowns: ["Actual customer demand is unverified."],
    },
    evidence: [{
      evidence_id: "official-doc-1",
      url: "https://example.com/research",
      retrieved_at: "2026-12-02T12:01:00Z",
      claim: "The source describes inventory reconciliation workflows.",
      claim_type: "source_claim",
      confidence: "medium",
      limitations: ["This does not establish market demand."],
    }],
    product: {
      product_id: crypto.randomUUID(),
      format: "xlsx",
      generator_id: "xlsx-inventory-checker",
      generator_version: "1.0.0",
      specification: { columns: ["sku", "expected", "counted"], options: { includeSummary: true }, sampleRows: 10 },
      output: {
        filename: "inventory-checker.xlsx",
        media_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        sha256: null,
        generation_status: "not_generated",
      },
    },
    listing_draft: {
      target_marketplace: "undecided",
      title: "Inventory Discrepancy Checker",
      description: "A spreadsheet template for comparing expected and counted quantities.",
      tags: ["inventory", "spreadsheet"],
      suggested_price: { amount: "4.99", currency: "USD", rationale: "Untested price hypothesis.", status: "hypothesis_only" },
      usage_instructions: ["Enter SKU and quantity values."],
      limitations: ["Synthetic data only; validate with your own workflow."],
    },
    platform_compliance: {
      platform: "undecided",
      checked_at: "2026-12-02T12:02:00Z",
      policy_sources: [{
        url: "https://example.com/policy",
        retrieved_at: "2026-12-02T12:02:00Z",
        relevant_rule: "Official policy page checked for relevant restrictions.",
      }],
      checks: [{ requirement: "No prohibited content", result: "pass", evidence: "Reviewed against the cited source." }],
      overall: "pass",
    },
    verification: {
      status: "passed",
      method: "Reopen generated workbook and inspect sheets and formulas.",
      independent_checker: "xlsx-independent-checker",
      checker_version: "1.0.0",
      checks: [{ name: "Workbook structure", result: "pass", details: "Expected sheets and headers were present." }],
      limitations: ["No real customer workbook was tested."],
    },
    cost: {
      recorded_at: "2026-12-02T12:03:00Z",
      neurons_before: 100,
      neurons_after: 112,
      neurons_used: 12,
      other_free_quota_usage: [],
      paid_cost: "0",
      notes: ["Measured from the provider quota counters."],
    },
  };
}

async function createPackage(value = packageFixture(), idempotencyKey = crypto.randomUUID()) {
  return request("/v1/product-packages", {
    method: "POST",
    body: JSON.stringify({ package: value, idempotency_key: idempotencyKey }),
  });
}

afterEach(async () => {
  try {
    while (true) {
      const listed = await request("/v1/owner/product-packages?limit=20", {}, ownerToken);
      if (!listed.ok) break;
      const { packages } = await listed.json();
      if (!packages.length) break;
      for (const item of packages) {
        await request("/v1/owner/product-packages/" + item.id + "/delete", { method: "POST" }, ownerToken);
      }
    }
    while (true) {
      const listed = await request("/v1/owner/artifacts?limit=20", {}, ownerToken);
      if (!listed.ok) break;
      const { artifacts } = await listed.json();
      if (!artifacts.length) break;
      for (const item of artifacts) {
        await request("/v1/owner/artifacts/" + item.id + "/delete", { method: "POST" }, ownerToken);
      }
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("durable product package metadata", () => {
  it("stores a canonical validated package and verifies agent read-back", async () => {
    const value = packageFixture();
    const created = await createPackage(value);
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ stored: true, duplicate: false, package: { product_id: value.product.product_id, revision: 1, status: "draft" } });
    const read = await request("/v1/product-packages/" + value.package_id);
    expect(read.status).toBe(200);
    const readBody = await read.json();
    expect(readBody.package).toMatchObject({ package_id: value.package_id, product: { product_id: value.product.product_id } });
    expect(readBody.metadata.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("returns identical idempotent retries and rejects conflicting reuse", async () => {
    const value = packageFixture();
    const key = crypto.randomUUID();
    const first = await createPackage(value, key);
    expect(first.status).toBe(201);
    const retry = await createPackage(value, key);
    expect(retry.status).toBe(200);
    expect((await retry.json()).duplicate).toBe(true);
    const changed = structuredClone(value);
    changed.listing_draft.title = "Changed title";
    const conflict = await createPackage(changed, key);
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).reason_code).toBe("product_package_idempotency_conflict");
  });

  it("requires owner authorization for list, detail, and delete", async () => {
    const value = packageFixture();
    const created = await createPackage(value);
    const id = (await created.json()).package.id;
    expect((await request("/v1/owner/product-packages", {}, token)).status).toBe(401);
    const listed = await request("/v1/owner/product-packages", {}, ownerToken);
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    expect(listedBody.packages).toContainEqual(expect.objectContaining({ id, status: "draft" }));
    expect(listedBody.packages[0]).not.toHaveProperty("content");
    const detail = await request("/v1/owner/product-packages/" + id, {}, ownerToken);
    expect(detail.status).toBe(200);
    expect((await detail.json()).package.package_id).toBe(value.package_id);
    expect((await request("/v1/owner/product-packages/" + id + "/delete", { method: "POST" }, token)).status).toBe(401);
    expect((await request("/v1/owner/product-packages/" + id + "/delete", { method: "POST" }, ownerToken)).status).toBe(200);
  });

  it("rejects invalid manifests before persistence", async () => {
    const value = packageFixture() as ReturnType<typeof packageFixture> & { injected_permission?: boolean };
    value.injected_permission = true;
    const rejected = await createPackage(value);
    expect(rejected.status).toBe(400);
    const listed = await request("/v1/owner/product-packages", {}, ownerToken);
    expect((await listed.json()).packages).toHaveLength(0);
  });

  it("counts product packages against the same 20-record HTML and CSV quota", async () => {
    for (let i = 0; i < 19; i++) {
      const response = await request("/v1/artifacts", {
        method: "POST",
        body: JSON.stringify({ name: "HTML " + i, content: html, idempotency_key: crypto.randomUUID() }),
      });
      expect(response.status).toBe(201);
    }
    expect((await createPackage()).status).toBe(201);
    const overflow = await request("/v1/artifacts", {
      method: "POST",
      body: JSON.stringify({ name: "Overflow", content: html, idempotency_key: crypto.randomUUID() }),
    });
    expect(overflow.status).toBe(429);
    expect((await overflow.json()).reason_code).toBe("artifact_storage_limit_reached");
  });
});
