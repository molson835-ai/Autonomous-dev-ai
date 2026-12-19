const API_ROOT = "https://api.github.com/repos/molson835-ai/Autonomous-dev-AI";
const API_HOST = "api.github.com";
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_TREE_ENTRIES = 500;
const MAX_WORKFLOW_RUNS = 20;
const MAX_WORKFLOW_JOBS = 20;
const MAX_WORKFLOW_STEPS = 50;
const MAX_FILE_BYTES = 64 * 1024;
const MAX_FILE_CHARS = 20_000;

export const REPOSITORY_READONLY_LIMITS = Object.freeze({
  maxFilesPerCall: 5,
  maxTreeEntries: MAX_TREE_ENTRIES,
  maxWorkflowRuns: MAX_WORKFLOW_RUNS,
  maxWorkflowJobs: MAX_WORKFLOW_JOBS,
  maxWorkflowSteps: MAX_WORKFLOW_STEPS,
  maxFileBytes: MAX_FILE_BYTES,
  maxFileChars: MAX_FILE_CHARS,
  maxResponseBytes: MAX_RESPONSE_BYTES,
  timeoutMs: REQUEST_TIMEOUT_MS,
});

class RepositoryReadError extends Error {
  constructor(code, status = null) {
    super(code);
    this.name = "RepositoryReadError";
    this.code = code;
    this.status = status;
  }
}

async function readBoundedText(response) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    throw new RepositoryReadError("response-too-large");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new RepositoryReadError("response-too-large");
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function getJson(path, fetchImpl) {
  const suffix = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  const url = new URL(`${API_ROOT}${suffix}`);
  if (url.protocol !== "https:" || url.hostname !== API_HOST || url.username || url.password) {
    throw new RepositoryReadError("blocked-url");
  }
  let response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
      },
    });
  } catch (error) {
    const name = error && typeof error === "object" ? error.name : "";
    throw new RepositoryReadError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network-error");
  }
  if (!response.ok) throw new RepositoryReadError(`github-http-${response.status}`, response.status);
  const contentType = response.headers.get("content-type") ?? "";
  if (!/application\/(?:vnd\.github\+)?json/i.test(contentType)) {
    throw new RepositoryReadError("unexpected-content-type");
  }
  const text = await readBoundedText(response);
  try {
    return JSON.parse(text);
  } catch {
    throw new RepositoryReadError("invalid-json");
  }
}

function assertPublicRepository(repository) {
  if (!repository || repository.full_name?.toLowerCase() !== "molson835-ai/autonomous-dev-ai") {
    throw new RepositoryReadError("repository-identity-mismatch");
  }
  if (repository.private !== false || repository.visibility !== "public") {
    throw new RepositoryReadError("repository-not-public");
  }
  if (typeof repository.default_branch !== "string" || !repository.default_branch) {
    throw new RepositoryReadError("default-branch-unavailable");
  }
}

async function getHead(fetchImpl) {
  const repository = await getJson("", fetchImpl);
  assertPublicRepository(repository);
  const branch = encodeURIComponent(repository.default_branch);
  const commit = await getJson(`/commits/${branch}`, fetchImpl);
  const sha = commit?.sha;
  const treeSha = commit?.commit?.tree?.sha;
  if (typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha) ||
      typeof treeSha !== "string" || !/^[a-f0-9]{40}$/i.test(treeSha)) {
    throw new RepositoryReadError("head-commit-unavailable");
  }
  return { repository, commit, sha, treeSha };
}

async function getCommitAtSha(requestedSha, fetchImpl) {
  const repository = await getJson("", fetchImpl);
  assertPublicRepository(repository);
  const commit = await getJson(`/commits/${encodeURIComponent(requestedSha)}`, fetchImpl);
  const sha = commit?.sha;
  const treeSha = commit?.commit?.tree?.sha;
  if (typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha) ||
      sha.toLowerCase() !== requestedSha.toLowerCase() ||
      typeof treeSha !== "string" || !/^[a-f0-9]{40}$/i.test(treeSha)) {
    throw new RepositoryReadError("commit-unavailable");
  }
  return { repository, commit, sha, treeSha };
}

function safeCommit(commit) {
  return {
    sha: commit.sha,
    message: String(commit.commit?.message ?? "").slice(0, 500),
    committedAt: commit.commit?.committer?.date ?? null,
    treeSha: commit.commit?.tree?.sha ?? null,
    parentShas: Array.isArray(commit.parents) ? commit.parents.slice(0, 4).map(parent => parent.sha) : [],
    url: commit.html_url ?? null,
  };
}

function safeGithubUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "github.com" && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function safeWorkflowRun(run) {
  return {
    id: Number.isSafeInteger(run?.id) ? run.id : null,
    name: String(run?.name ?? "").slice(0, 120),
    displayTitle: String(run?.display_title ?? run?.name ?? "").slice(0, 160),
    event: String(run?.event ?? "").slice(0, 40),
    status: String(run?.status ?? "").slice(0, 40),
    conclusion: typeof run?.conclusion === "string" ? run.conclusion.slice(0, 40) : null,
    branch: String(run?.head_branch ?? "").slice(0, 120),
    headSha: typeof run?.head_sha === "string" && /^[a-f0-9]{40}$/i.test(run.head_sha) ? run.head_sha : null,
    runNumber: Number.isSafeInteger(run?.run_number) ? run.run_number : null,
    createdAt: typeof run?.created_at === "string" ? run.created_at.slice(0, 40) : null,
    updatedAt: typeof run?.updated_at === "string" ? run.updated_at.slice(0, 40) : null,
    url: safeGithubUrl(run?.html_url),
  };
}

function safeWorkflowStep(step) {
  return {
    number: Number.isSafeInteger(step?.number) ? step.number : null,
    name: String(step?.name ?? "").slice(0, 160),
    status: String(step?.status ?? "").slice(0, 40),
    conclusion: typeof step?.conclusion === "string" ? step.conclusion.slice(0, 40) : null,
    startedAt: typeof step?.started_at === "string" ? step.started_at.slice(0, 40) : null,
    completedAt: typeof step?.completed_at === "string" ? step.completed_at.slice(0, 40) : null,
  };
}

function safeWorkflowJob(job) {
  const allSteps = Array.isArray(job?.steps) ? job.steps : [];
  return {
    id: Number.isSafeInteger(job?.id) && job.id > 0 ? job.id : null,
    name: String(job?.name ?? "").slice(0, 160),
    status: String(job?.status ?? "").slice(0, 40),
    conclusion: typeof job?.conclusion === "string" ? job.conclusion.slice(0, 40) : null,
    startedAt: typeof job?.started_at === "string" ? job.started_at.slice(0, 40) : null,
    completedAt: typeof job?.completed_at === "string" ? job.completed_at.slice(0, 40) : null,
    url: safeGithubUrl(job?.html_url),
    totalSteps: allSteps.length,
    stepsTruncated: allSteps.length > MAX_WORKFLOW_STEPS,
    steps: allSteps.slice(0, MAX_WORKFLOW_STEPS).map(safeWorkflowStep),
  };
}

async function readWorkflowJobs(runId, fetchImpl) {
  const repository = await getJson("", fetchImpl);
  assertPublicRepository(repository);
  const result = await getJson(`/actions/runs/${runId}/jobs?per_page=100`, fetchImpl);
  if (!Array.isArray(result?.jobs)) {
    throw new RepositoryReadError("workflow-jobs-unavailable");
  }
  const jobs = result.jobs.slice(0, MAX_WORKFLOW_JOBS).map(safeWorkflowJob);
  const totalCount = Number.isSafeInteger(result.total_count) && result.total_count >= 0
    ? result.total_count
    : jobs.length;
  return {
    repository: repository.full_name,
    runId,
    totalCount,
    returnedCount: jobs.length,
    truncated: totalCount > jobs.length,
    jobs,
  };
}

async function readWorkflowRuns(maxRuns, fetchImpl) {
  const repository = await getJson("", fetchImpl);
  assertPublicRepository(repository);
  const branch = encodeURIComponent(repository.default_branch);
  const result = await getJson(`/actions/runs?branch=${branch}&per_page=${maxRuns}`, fetchImpl);
  if (!Array.isArray(result?.workflow_runs)) {
    throw new RepositoryReadError("workflow-runs-unavailable");
  }
  const workflowRuns = result.workflow_runs.slice(0, maxRuns).map(safeWorkflowRun);
  const totalCount = Number.isSafeInteger(result.total_count) && result.total_count >= 0
    ? result.total_count
    : workflowRuns.length;
  return {
    repository: repository.full_name,
    branch: repository.default_branch,
    totalCount,
    returnedCount: workflowRuns.length,
    truncated: totalCount > workflowRuns.length,
    workflowRuns,
  };
}

function validatePath(path) {
  if (typeof path !== "string" || path.length < 1 || path.length > 240 ||
      path.startsWith("/") || path.includes("\\") ||
      path.split("/").some(part => !part || part === "." || part === "..") ||
      path.split("/").some(part => part.toLowerCase() === ".git")) {
    throw new RepositoryReadError("invalid-repository-path");
  }
  return path;
}

async function readOneFile(path, sha, fetchImpl) {
  try {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const ref = encodeURIComponent(sha);
    const file = await getJson(`/contents/${encodedPath}?ref=${ref}`, fetchImpl);
    if (file.type !== "file" || file.encoding !== "base64" || typeof file.content !== "string") {
      return { path, error: "not-a-supported-text-file" };
    }
    const size = Number(file.size);
    if (!Number.isFinite(size) || size < 0 || size > MAX_FILE_BYTES) {
      return { path, size: Number.isFinite(size) ? size : null, error: "file-size-limit" };
    }
    const content = Buffer.from(file.content.replace(/\s/g, ""), "base64").toString("utf8");
    if (content.includes("\u0000")) return { path, size, error: "binary-file-not-supported" };
    return {
      path,
      sha: file.sha ?? null,
      size,
      content: content.slice(0, MAX_FILE_CHARS),
      truncated: content.length > MAX_FILE_CHARS,
      commitSha: sha,
    };
  } catch (error) {
    return {
      path,
      error: error instanceof RepositoryReadError ? error.code : "read-failed",
      ...(error instanceof RepositoryReadError && error.status ? { httpStatus: error.status } : {}),
    };
  }
}

export async function runRepositoryReadOnly(input, fetchImpl = fetch) {
  try {
    const action = input?.action;
    if (!["metadata", "tree", "read_files", "commit", "workflow_runs", "workflow_jobs"].includes(action)) {
      throw new RepositoryReadError("unsupported-action");
    }

    if ((action === "commit" || action === "read_files") && input.commitSha !== undefined &&
        (typeof input.commitSha !== "string" || !/^[a-f0-9]{40}$/i.test(input.commitSha))) {
      throw new RepositoryReadError("invalid-commit-sha");
    }

    if (action === "workflow_jobs") {
      const runId = input.runId;
      if (!Number.isSafeInteger(runId) || runId < 1) {
        throw new RepositoryReadError("invalid-workflow-run-id");
      }
      return await readWorkflowJobs(runId, fetchImpl);
    }

    if (input.runId !== undefined) {
      throw new RepositoryReadError("workflow-run-id-only-valid-for-workflow-jobs");
    }

    if (action === "workflow_runs") {
      const maxRuns = input.maxRuns ?? 10;
      if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > MAX_WORKFLOW_RUNS) {
        throw new RepositoryReadError("invalid-workflow-run-limit");
      }
      return await readWorkflowRuns(maxRuns, fetchImpl);
    }
    if (input.maxRuns !== undefined) {
      throw new RepositoryReadError("workflow-run-limit-only-valid-for-workflow-runs");
    }

    if (action === "read_files") {
      if (!Array.isArray(input.paths) || input.paths.length < 1 || input.paths.length > 5) {
        throw new RepositoryReadError("file-count-limit");
      }
      input.paths.forEach(validatePath);
    }

    if (action === "commit" && input.commitSha) {
      const repository = await getJson("", fetchImpl);
      assertPublicRepository(repository);
      const commit = await getJson(`/commits/${encodeURIComponent(input.commitSha)}`, fetchImpl);
      return { repository: repository.full_name, commit: safeCommit(commit) };
    }

    const revision = action === "read_files" && input.commitSha !== undefined
      ? await getCommitAtSha(input.commitSha, fetchImpl)
      : await getHead(fetchImpl);
    const { repository, commit, sha, treeSha } = revision;

    if (action === "metadata") {
      return {
        repository: repository.full_name,
        visibility: repository.visibility,
        defaultBranch: repository.default_branch,
        latestCommitSha: sha,
        latestCommitUrl: commit.html_url ?? null,
      };
    }

    if (action === "commit") {
      return { repository: repository.full_name, commit: safeCommit(commit) };
    }

    if (action === "read_files") {
      const files = [];
      for (const filePath of input.paths) files.push(await readOneFile(filePath, sha, fetchImpl));
      return { repository: repository.full_name, commitSha: sha, files };
    }

    const tree = await getJson(`/git/trees/${encodeURIComponent(treeSha)}?recursive=1`, fetchImpl);
    if (!Array.isArray(tree.tree)) throw new RepositoryReadError("tree-unavailable");
    return {
      repository: repository.full_name,
      commitSha: sha,
      treeSha,
      truncated: Boolean(tree.truncated) || tree.tree.length > MAX_TREE_ENTRIES,
      totalEntriesReported: tree.tree.length,
      entries: tree.tree.slice(0, MAX_TREE_ENTRIES).map(entry => ({
        path: entry.path,
        type: entry.type,
        ...(Number.isFinite(entry.size) ? { size: entry.size } : {}),
        sha: entry.sha,
      })),
    };
  } catch (error) {
    if (error instanceof RepositoryReadError) {
      return { error: error.code, ...(error.status ? { httpStatus: error.status } : {}) };
    }
    return { error: "repository-read-failed" };
  }
}
