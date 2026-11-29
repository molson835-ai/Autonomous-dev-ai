const API_ROOT = "https://api.github.com";
const API_HOST = "api.github.com";
const REPOSITORY = "molson835-ai/Autonomous-dev-ai";
const TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 64 * 1024;

async function readJson(response) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) return null;
  if (!response.body) return {};
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const text = new TextDecoder().decode(bytes);
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

async function getGithubJson(path, token, fetchImpl) {
  const url = new URL(path, API_ROOT);
  if (url.protocol !== "https:" || url.hostname !== API_HOST) {
    return { state: "blocked-destination", status: null, payload: null };
  }
  try {
    const response = await fetchImpl(url.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: "application/vnd.github+json",
        authorization: "Bearer " + token,
        "x-github-api-version": "2022-11-28",
      },
    });
    if (!response.ok) {
      return {
        state: response.status === 401 ? "rejected" :
          response.status === 403 ? "forbidden" :
          response.status === 404 ? "not-found-or-not-visible" : "http-error",
        status: response.status,
        payload: null,
      };
    }
    const payload = await readJson(response);
    return payload ? { state: "accepted", status: response.status, payload } :
      { state: "invalid-response", status: response.status, payload: null };
  } catch (error) {
    const name = error && typeof error === "object" ? error.name : "";
    return {
      state: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network-error",
      status: null,
      payload: null,
    };
  }
}

/**
 * Read-only GitHub credential preflight. Never logs, returns, or persists the
 * token. A successful GET proves authentication and repository read access,
 * not GitHub Contents/Pull Requests write permission.
 */
export async function probeGithubRepositoryAccess({
  token,
  fetchImpl = fetch,
} = {}) {
  const configured = typeof token === "string" && token.length >= 20 && token.length <= 500;
  const base = {
    credential: configured ? "present-format-plausible" : "missing-or-invalid-format",
    authentication: "not-tested",
    githubLogin: null,
    repository: REPOSITORY,
    repositoryAccess: "not-tested",
    writePermission: "not-verifiable-with-read-only-requests",
    probesPerformed: [],
  };
  if (!configured) {
    return { ...base, status: "blocked-missing-credential" };
  }

  const user = await getGithubJson("/user", token, fetchImpl);
  base.probesPerformed.push("GET /user");
  base.authentication = user.state;
  if (user.state !== "accepted") {
    return { ...base, status: "github-authentication-not-confirmed" };
  }
  if (typeof user.payload?.login !== "string" || !user.payload.login) {
    return { ...base, authentication: "invalid-user-response", status: "github-authentication-not-confirmed" };
  }
  base.githubLogin = user.payload.login;

  const repository = await getGithubJson("/repos/" + REPOSITORY, token, fetchImpl);
  base.probesPerformed.push("GET /repos/" + REPOSITORY);
  if (repository.state !== "accepted") {
    base.repositoryAccess = repository.state;
    return { ...base, status: "github-repository-access-not-confirmed" };
  }
  const fullName = repository.payload?.full_name;
  if (typeof fullName !== "string" || fullName.toLowerCase() !== REPOSITORY.toLowerCase()) {
    base.repositoryAccess = "identity-mismatch";
    return { ...base, status: "github-repository-identity-mismatch" };
  }
  base.repositoryAccess = "confirmed";
  return { ...base, status: "read-only-preflight-passed" };
}
