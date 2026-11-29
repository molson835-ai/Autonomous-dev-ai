import test from "node:test";
import assert from "node:assert/strict";
import { probeGithubRepositoryAccess } from "../agent/lib/github-readonly-preflight.mjs";

function response(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("missing token is reported without making a network request", async () => {
  let calls = 0;
  const result = await probeGithubRepositoryAccess({
    token: "",
    fetchImpl: async () => { calls += 1; throw new Error("must not run"); },
  });
  assert.equal(result.credential, "missing-or-invalid-format");
  assert.equal(result.status, "blocked-missing-credential");
  assert.equal(calls, 0);
});

test("validates GitHub identity and exact repository using GET requests only", async () => {
  const calls = [];
  const result = await probeGithubRepositoryAccess({
    token: "ghp_example_token_value_long_enough",
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, authorization: init.headers.authorization });
      if (url.endsWith("/user")) return response(200, { login: "molson835-ai", id: 123 });
      return response(200, { full_name: "molson835-ai/Autonomous-dev-ai" });
    },
  });
  assert.equal(result.status, "read-only-preflight-passed");
  assert.equal(result.authentication, "accepted");
  assert.equal(result.githubLogin, "molson835-ai");
  assert.equal(result.repositoryAccess, "confirmed");
  assert.equal(result.writePermission, "not-verifiable-with-read-only-requests");
  assert.deepEqual(calls.map(call => call.method), ["GET", "GET"]);
  assert.ok(calls.every(call => call.authorization === "Bearer ghp_example_token_value_long_enough"));
  assert.equal(JSON.stringify(result).includes("ghp_example_token_value_long_enough"), false);
});

test("reports rejected credentials without exposing response bodies", async () => {
  const result = await probeGithubRepositoryAccess({
    token: "ghp_example_token_value_long_enough",
    fetchImpl: async () => response(401, { message: "secret-bearing error text" }),
  });
  assert.equal(result.authentication, "rejected");
  assert.equal(result.status, "github-authentication-not-confirmed");
  assert.equal(JSON.stringify(result).includes("secret-bearing"), false);
});

test("distinguishes authenticated account from missing repository visibility", async () => {
  let calls = 0;
  const result = await probeGithubRepositoryAccess({
    token: "ghp_example_token_value_long_enough",
    fetchImpl: async () => ++calls === 1
      ? response(200, { login: "molson835-ai" })
      : response(404, { message: "Not Found" }),
  });
  assert.equal(result.authentication, "accepted");
  assert.equal(result.repositoryAccess, "not-found-or-not-visible");
  assert.equal(result.status, "github-repository-access-not-confirmed");
});

test("network failures are sanitized", async () => {
  const result = await probeGithubRepositoryAccess({
    token: "ghp_example_token_value_long_enough",
    fetchImpl: async () => { throw new Error("Bearer secret must not escape"); },
  });
  assert.equal(result.authentication, "network-error");
  assert.equal(result.status, "github-authentication-not-confirmed");
  assert.equal(JSON.stringify(result).includes("Bearer secret"), false);
});
