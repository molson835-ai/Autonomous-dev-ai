import test from "node:test";
import assert from "node:assert/strict";
import { runRepositoryReadOnly, REPOSITORY_READONLY_LIMITS } from "../../agent/lib/repository-readonly.mjs";

const SHA = "a".repeat(40);
const TREE_SHA = "b".repeat(40);

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function mockFetch(routes, calls = []) {
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(new URL(url).hostname, "api.github.com");
    assert.equal("authorization" in options.headers, false);
    const route = routes[String(url)];
    return route ?? jsonResponse({ message: "Not Found" }, 404);
  };
  return { fetchImpl, calls };
}

const repository = {
  full_name: "molson835-ai/Autonomous-dev-AI",
  private: false,
  visibility: "public",
  default_branch: "main",
};

const head = {
  sha: SHA,
  html_url: "https://github.com/molson835-ai/Autonomous-dev-ai/commit/" + SHA,
  commit: { tree: { sha: TREE_SHA }, message: "test head", committer: { date: "2026-11-27T00:00:00Z" } },
  parents: [],
};

test("metadata reports the public repository and pinned default-branch commit", async () => {
  const { fetchImpl, calls } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/commits/main": jsonResponse(head),
  });
  const result = await runRepositoryReadOnly({ action: "metadata" }, fetchImpl);
  assert.equal(result.visibility, "public");
  assert.equal(result.defaultBranch, "main");
  assert.equal(result.latestCommitSha, SHA);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.options.method === "GET"));
});

test("file reads are limited, unauthenticated, and pinned to the same commit SHA", async () => {
  const calls = [];
  const encoded = Buffer.from("{\"name\":\"test\"}").toString("base64");
  const readme = Buffer.from("# Test README").toString("base64");
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/commits/main": jsonResponse(head),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/contents/package.json?ref=${SHA}`]: jsonResponse({ type: "file", encoding: "base64", content: encoded, size: 15, sha: "c".repeat(40) }),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/contents/README.md?ref=${SHA}`]: jsonResponse({ type: "file", encoding: "base64", content: readme, size: 13, sha: "d".repeat(40) }),
  }, calls);
  const result = await runRepositoryReadOnly({ action: "read_files", paths: ["package.json", "README.md"] }, fetchImpl);
  assert.equal(result.commitSha, SHA);
  assert.deepEqual(result.files.map(file => file.content), ['{"name":"test"}', "# Test README"]);
  assert.ok(calls.every(call => call.options.method === "GET"));
  assert.ok(calls.every(call => !JSON.stringify(call.options.headers).toLowerCase().includes("authorization")));
});

test("file reads honor an explicitly supplied commit SHA", async () => {
  const requestedSha = "f".repeat(40);
  const requestedTreeSha = "9".repeat(40);
  const calls = [];
  const content = Buffer.from("# Pinned revision").toString("base64");
  const requestedCommit = {
    ...head,
    sha: requestedSha,
    commit: { ...head.commit, tree: { sha: requestedTreeSha }, message: "pinned test commit" },
  };
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/commits/${requestedSha}`]: jsonResponse(requestedCommit),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/contents/README.md?ref=${requestedSha}`]: jsonResponse({
      type: "file", encoding: "base64", content, size: 17, sha: "c".repeat(40),
    }),
  }, calls);

  const result = await runRepositoryReadOnly({
    action: "read_files",
    paths: ["README.md"],
    commitSha: requestedSha,
  }, fetchImpl);

  assert.equal(result.commitSha, requestedSha);
  assert.equal(result.files[0].content, "# Pinned revision");
  assert.ok(calls.some(call => call.url.endsWith(`/commits/${requestedSha}`)));
  assert.ok(calls.some(call => call.url.endsWith(`/contents/README.md?ref=${requestedSha}`)));
  assert.ok(!calls.some(call => call.url.endsWith("/commits/main")));
});

test("path traversal and excessive file requests are rejected before network access", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("should not fetch"); };
  const traversal = await runRepositoryReadOnly({ action: "read_files", paths: ["../secrets.txt"] }, fetchImpl);
  assert.equal(traversal.error, "invalid-repository-path");
  const tooMany = await runRepositoryReadOnly({ action: "read_files", paths: Array(6).fill("README.md") }, fetchImpl);
  assert.equal(tooMany.error, "file-count-limit");
  assert.equal(calls, 0);
});

test("tree output is bounded and records truncation", async () => {
  const entries = Array.from({ length: REPOSITORY_READONLY_LIMITS.maxTreeEntries + 3 }, (_, index) => ({
    path: `file-${index}.txt`, type: "blob", sha: "e".repeat(40), size: 10,
  }));
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/commits/main": jsonResponse(head),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/git/trees/${TREE_SHA}?recursive=1`]: jsonResponse({ tree: entries, truncated: false }),
  });
  const result = await runRepositoryReadOnly({ action: "tree" }, fetchImpl);
  assert.equal(result.entries.length, REPOSITORY_READONLY_LIMITS.maxTreeEntries);
  assert.equal(result.truncated, true);
});

test("private repositories fail closed", async () => {
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse({ ...repository, private: true, visibility: "private" }),
  });
  const result = await runRepositoryReadOnly({ action: "metadata" }, fetchImpl);
  assert.equal(result.error, "repository-not-public");
});


test("workflow status returns a bounded sanitized view of default-branch Actions runs", async () => {
  const calls = [];
  const runs = [
    {
      id: 101, name: "CI", display_title: "Verify main", event: "push",
      status: "completed", conclusion: "success", head_branch: "main",
      head_sha: SHA, run_number: 42, created_at: "2026-12-18T12:00:00Z",
      updated_at: "2026-12-18T12:01:00Z",
      html_url: "https://github.com/molson835-ai/Autonomous-dev-ai/actions/runs/101",
    },
    {
      id: 102, name: "Gemini regression", display_title: "Late stream check",
      event: "push", status: "in_progress", conclusion: null, head_branch: "main",
      head_sha: SHA, run_number: 9, created_at: "2026-12-18T12:02:00Z",
      updated_at: "2026-12-18T12:03:00Z",
      html_url: "https://github.com/molson835-ai/Autonomous-dev-ai/actions/runs/102",
    },
  ];
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/actions/runs?branch=main&per_page=2": jsonResponse({
      total_count: 7, workflow_runs: runs,
    }),
  }, calls);

  const result = await runRepositoryReadOnly({ action: "workflow_runs", maxRuns: 2 }, fetchImpl);
  assert.equal(result.branch, "main");
  assert.equal(result.totalCount, 7);
  assert.equal(result.returnedCount, 2);
  assert.equal(result.truncated, true);
  assert.equal(result.workflowRuns[0].conclusion, "success");
  assert.equal(result.workflowRuns[1].status, "in_progress");
  assert.equal(result.workflowRuns[0].url, runs[0].html_url);
  assert.ok(calls.every(call => call.options.method === "GET"));
  assert.ok(calls.every(call => !JSON.stringify(call.options.headers).toLowerCase().includes("authorization")));
});

test("workflow status enforces a strict result limit before network access", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("should not fetch"); };
  const tooSmall = await runRepositoryReadOnly({ action: "workflow_runs", maxRuns: 0 }, fetchImpl);
  const tooLarge = await runRepositoryReadOnly({ action: "workflow_runs", maxRuns: REPOSITORY_READONLY_LIMITS.maxWorkflowRuns + 1 }, fetchImpl);
  const misplaced = await runRepositoryReadOnly({ action: "metadata", maxRuns: 2 }, fetchImpl);
  assert.equal(tooSmall.error, "invalid-workflow-run-limit");
  assert.equal(tooLarge.error, "invalid-workflow-run-limit");
  assert.equal(misplaced.error, "workflow-run-limit-only-valid-for-workflow-runs");
  assert.equal(calls, 0);
});

test("workflow status rejects malformed API responses and untrusted run URLs", async () => {
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/actions/runs?branch=main&per_page=10": jsonResponse({
      total_count: 1,
      workflow_runs: [{
        id: 1, name: "Untrusted", status: "completed", conclusion: "failure",
        html_url: "https://attacker.example/run",
      }],
    }),
  });
  const result = await runRepositoryReadOnly({ action: "workflow_runs" }, fetchImpl);
  assert.equal(result.workflowRuns[0].url, null);

  const malformed = await runRepositoryReadOnly({ action: "workflow_runs" }, async (url) =>
    String(url).endsWith("/actions/runs?branch=main&per_page=10")
      ? jsonResponse({ total_count: 1, workflow_runs: "not-an-array" })
      : jsonResponse(repository));
  assert.equal(malformed.error, "workflow-runs-unavailable");
});


test("workflow job inspection returns bounded sanitized jobs and step summaries", async () => {
  const calls = [];
  const runId = 50434238731;
  const jobId = 987654321;
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/actions/runs/${runId}/jobs?per_page=100`]: jsonResponse({
      total_count: 2,
      jobs: [{
        id: jobId,
        name: "test-and-build",
        status: "completed",
        conclusion: "failure",
        started_at: "2026-12-19T02:52:50Z",
        completed_at: "2026-12-19T02:53:20Z",
        html_url: "https://github.com/molson835-ai/Autonomous-dev-ai/actions/runs/50434238731/job/987654321",
        steps: [
          { number: 1, name: "Checkout", status: "completed", conclusion: "success" },
          { number: 2, name: "Run tests", status: "completed", conclusion: "failure" },
        ],
        runner_name: "untrusted-runner-detail",
        check_run_url: "https://attacker.example/check",
      }],
    }),
  }, calls);

  const result = await runRepositoryReadOnly({ action: "workflow_jobs", runId }, fetchImpl);
  assert.equal(result.runId, runId);
  assert.equal(result.totalCount, 2);
  assert.equal(result.returnedCount, 1);
  assert.equal(result.jobs[0].id, jobId);
  assert.equal(result.jobs[0].conclusion, "failure");
  assert.equal(result.jobs[0].steps[1].name, "Run tests");
  assert.equal(result.jobs[0].steps[1].conclusion, "failure");
  assert.equal(result.jobs[0].url, "https://github.com/molson835-ai/Autonomous-dev-ai/actions/runs/50434238731/job/987654321");
  assert.equal(Object.hasOwn(result.jobs[0], "runner_name"), false);
  assert.equal(Object.hasOwn(result.jobs[0], "check_run_url"), false);
  assert.ok(calls.every(call => call.options.method === "GET"));
  assert.ok(calls.every(call => !JSON.stringify(call.options.headers).toLowerCase().includes("authorization")));
});

test("workflow job and step summaries enforce job and step output bounds", async () => {
  const runId = 77;
  const jobs = Array.from({ length: REPOSITORY_READONLY_LIMITS.maxWorkflowJobs + 2 }, (_, index) => ({
    id: index + 1,
    name: `job-${index}`,
    status: "completed",
    conclusion: "success",
    steps: Array.from({ length: REPOSITORY_READONLY_LIMITS.maxWorkflowSteps + 3 }, (_, step) => ({
      number: step + 1,
      name: `step-${step}`,
      status: "completed",
      conclusion: "success",
    })),
  }));
  const { fetchImpl } = mockFetch({
    "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI": jsonResponse(repository),
    [`https://api.github.com/repos/molson835-ai/Autonomous-dev-AI/actions/runs/${runId}/jobs?per_page=100`]: jsonResponse({
      total_count: jobs.length,
      jobs,
    }),
  });
  const result = await runRepositoryReadOnly({ action: "workflow_jobs", runId }, fetchImpl);
  assert.equal(result.jobs.length, REPOSITORY_READONLY_LIMITS.maxWorkflowJobs);
  assert.equal(result.truncated, true);
  assert.equal(result.jobs[0].steps.length, REPOSITORY_READONLY_LIMITS.maxWorkflowSteps);
  assert.equal(result.jobs[0].totalSteps, REPOSITORY_READONLY_LIMITS.maxWorkflowSteps + 3);
  assert.equal(result.jobs[0].stepsTruncated, true);
});

test("workflow job inspection rejects invalid or misplaced run IDs before network access", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("should not fetch"); };
  const missing = await runRepositoryReadOnly({ action: "workflow_jobs" }, fetchImpl);
  const zero = await runRepositoryReadOnly({ action: "workflow_jobs", runId: 0 }, fetchImpl);
  const unsafe = await runRepositoryReadOnly({ action: "workflow_jobs", runId: Number.MAX_SAFE_INTEGER + 1 }, fetchImpl);
  const misplaced = await runRepositoryReadOnly({ action: "metadata", runId: 7 }, fetchImpl);
  assert.equal(missing.error, "invalid-workflow-run-id");
  assert.equal(zero.error, "invalid-workflow-run-id");
  assert.equal(unsafe.error, "invalid-workflow-run-id");
  assert.equal(misplaced.error, "workflow-run-id-only-valid-for-workflow-jobs");
  assert.equal(calls, 0);
});

test("workflow job inspection rejects malformed API responses", async () => {
  const runId = 88;
  const result = await runRepositoryReadOnly({ action: "workflow_jobs", runId }, async (url) =>
    String(url).endsWith(`/actions/runs/${runId}/jobs?per_page=100`)
      ? jsonResponse({ total_count: 1, jobs: "not-an-array" })
      : jsonResponse(repository));
  assert.equal(result.error, "workflow-jobs-unavailable");
});
