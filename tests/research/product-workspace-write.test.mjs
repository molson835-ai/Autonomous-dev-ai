import test from "node:test";
import assert from "node:assert/strict";
import {
  isAuthorizedDigitalProductTask,
  runProductWorkspaceWrite,
  ProductWorkspaceWritePolicy,
} from "../../agent/lib/product-workspace-write.mjs";

const SHA = "a".repeat(40);
const TREE = "b".repeat(40);
const BLOB = "c".repeat(40);
const NEW_TREE = "d".repeat(40);
const COMMIT = "e".repeat(40);
const BRANCH = "eve/digital-products/first-tool";
const TOKEN = "test-token-for-unit-tests-123456";
const validTask = {
  status: "running", goal_id: "eve-digital-product-pipeline",
  scope_id: "eve_digital_product_pipeline", task_type: "development",
  approved_scope: "products/digital-products/",
  mission_authorized: false,
};

function response(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

test("authorization requires the exact running server-authorized digital product task", () => {
  assert.equal(isAuthorizedDigitalProductTask(validTask), true);
  for (const change of [
    { status: "queued" }, { goal_id: "first-100-revenue-development" },
    { scope_id: "first_100_revenue_development" }, { task_type: "outreach" },
    { approved_scope: "products/digital-products/ and whole repository" },
    { mission_authorized: true }, { approved_scope: "products/other/" },
  ]) assert.equal(isAuthorizedDigitalProductTask({ ...validTask, ...change }), false);
  assert.equal(isAuthorizedDigitalProductTask(null), false);
});

test("policy fixes the repository, goal, path, branch prefix, and file size", () => {
  assert.equal(ProductWorkspaceWritePolicy.repository, "molson835-ai/Autonomous-dev-ai");
  assert.equal(ProductWorkspaceWritePolicy.goalId, "eve-digital-product-pipeline");
  assert.equal(ProductWorkspaceWritePolicy.scopeId, "eve_digital_product_pipeline");
  assert.equal(ProductWorkspaceWritePolicy.productPath, "products/digital-products/");
  assert.equal(ProductWorkspaceWritePolicy.branchPrefix, "eve/digital-products/");
  assert.equal(ProductWorkspaceWritePolicy.maxFileBytes, 64 * 1024);
});

test("missing credential fails closed without a network request", async () => {
  let calls = 0;
  const result = await runProductWorkspaceWrite({
    action: "create_branch", branchName: BRANCH, expectedBaseSha: SHA,
  }, undefined, async () => { calls += 1; });
  assert.equal(result.error, "repository-write-token-not-configured");
  assert.equal(calls, 0);
});

test("branch creation checks the exact main SHA and rejects other prefixes", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(String(url));
    if (String(url).endsWith("/git/ref/heads/main")) return response({ object: { sha: SHA } });
    if (String(url).endsWith("/git/refs")) {
      const body = JSON.parse(options.body);
      assert.equal(body.ref, "refs/heads/" + BRANCH);
      assert.equal(body.sha, SHA);
      return response({ ref: body.ref }, 201);
    }
    throw new Error("unexpected endpoint");
  };
  const result = await runProductWorkspaceWrite({
    action: "create_branch", branchName: BRANCH, expectedBaseSha: SHA,
  }, TOKEN, fetchImpl);
  assert.equal(result.status, "branch_created");
  assert.equal(calls.length, 2);
  const bad = await runProductWorkspaceWrite({
    action: "create_branch", branchName: "feature/unrestricted", expectedBaseSha: SHA,
  }, TOKEN, async () => { throw new Error("must not fetch"); });
  assert.equal(bad.error, "branch-outside-product-workspace");
});

test("writes reject other paths, traversal, hidden git data, and binary extensions before network access", async () => {
  for (const path of [
    "README.md", "products/other-project/index.html",
    "products/digital-products/../README.md",
    "products/digital-products/.git/config",
    "products/digital-products/binary.exe",
    "products/digital-products/space name.html",
    "products/digital-products/%2e%2e/README.md",
    "products/digital-products/nul.html",
  ]) {
    const result = await runProductWorkspaceWrite({
      action: "write_file", branchName: BRANCH, path, content: path.endsWith("nul.html") ? "bad\u0000content" : "x",
      message: "test update", expectedHeadSha: SHA,
    }, TOKEN, async () => { throw new Error("must not fetch"); });
    assert.ok(result.error, path);
  }
});

test("writes use expected head and a non-force Git Data API update", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    assert.equal(new URL(url).hostname, "api.github.com");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.authorization, "Bearer " + TOKEN);
    if (String(url).endsWith("/git/ref/heads/" + BRANCH)) return response({ object: { sha: SHA } });
    if (String(url).endsWith("/git/commits/" + SHA)) return response({ tree: { sha: TREE } });
    if (String(url).endsWith("/git/blobs")) return response({ sha: BLOB }, 201);
    if (String(url).endsWith("/git/trees")) {
      const body = JSON.parse(options.body);
      assert.equal(body.tree[0].path, "products/digital-products/index.html");
      return response({ sha: NEW_TREE }, 201);
    }
    if (String(url).endsWith("/git/commits")) return response({ sha: COMMIT }, 201);
    if (String(url).endsWith("/git/refs/heads/" + BRANCH)) {
      assert.equal(options.method, "PATCH");
      assert.equal(JSON.parse(options.body).force, false);
      return response({ object: { sha: COMMIT } });
    }
    throw new Error("unexpected endpoint " + url);
  };
  const result = await runProductWorkspaceWrite({
    action: "write_file", branchName: BRANCH,
    path: "products/digital-products/index.html", content: "<h1>Product</h1>",
    message: "Add first product page", expectedHeadSha: SHA,
  }, TOKEN, fetchImpl);
  assert.equal(result.status, "file_committed");
  assert.equal(result.commitSha, COMMIT);
  assert.equal(calls.length, 6);
});

test("draft PR checks every changed file remains in the digital product workspace", async () => {
  const fetchImpl = async (url, options) => {
    if (String(url).endsWith("/git/ref/heads/" + BRANCH)) return response({ object: { sha: SHA } });
    if (String(url).includes("/compare/main...")) return response({
      ahead_by: 1, files: [{ filename: "products/digital-products/index.html" }],
    });
    if (String(url).endsWith("/pulls")) {
      const body = JSON.parse(options.body);
      assert.equal(body.base, "main");
      assert.equal(body.head, BRANCH);
      assert.equal(body.draft, true);
      assert.equal(body.maintainer_can_modify, false);
      return response({ number: 240, html_url: "https://github.com/molson835-ai/Autonomous-dev-ai/pull/240" }, 201);
    }
    throw new Error("unexpected endpoint " + url);
  };
  const result = await runProductWorkspaceWrite({
    action: "open_pull_request", branchName: BRANCH, expectedHeadSha: SHA,
    title: "Add first product", body: "Ready for owner review.",
  }, TOKEN, fetchImpl);
  assert.equal(result.status, "draft_pull_request_opened");
  assert.equal(result.draft, true);

  const outside = await runProductWorkspaceWrite({
    action: "open_pull_request", branchName: BRANCH, expectedHeadSha: SHA,
    title: "Attempt outside path",
  }, TOKEN, async (url) => {
    if (String(url).endsWith("/git/ref/heads/" + BRANCH)) return response({ object: { sha: SHA } });
    return response({ ahead_by: 1, files: [{ filename: "agent/agent.ts" }] });
  });
  assert.equal(outside.error, "pull-request-diff-outside-product-workspace");
});
