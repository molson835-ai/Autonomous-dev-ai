# Eve read-only repository visibility

## Scope

Eve can inspect only the public repository `molson835-ai/Autonomous-dev-AI`. The tool does not use a GitHub token, OAuth grant, repository permission, Cloudflare secret, or user credential. The repository is verified public through GitHub repository metadata.

## Available operations

The `repository_readonly` tool supports:

- `metadata`: repository visibility, default branch, and latest default-branch commit SHA.
- `tree`: a recursive file tree pinned to the default-branch commit; output is capped at 500 entries.
- `read_files`: one to five repository-relative text files, each no larger than 64 KiB, read at the same default-branch commit SHA or at an explicitly supplied full `commitSha`.
- `commit`: metadata for the latest commit or a supplied full commit SHA.
- `workflow_runs`: up to 20 recent GitHub Actions runs for the repository default branch.
- `workflow_jobs`: up to 20 jobs for one positive workflow run ID, with up to 50 sanitized step summaries per job. Job and step details include names, status, conclusions, timestamps, and validated GitHub URLs only; raw job payloads and logs are not returned.

## Technical enforcement

- Repository owner/name and API hostname are constants in the implementation; callers cannot select another repository or host.
- Requests are HTTPS GET only, use `redirect: "error"`, and carry no Authorization header.
- No user-supplied URL, HTTP method, headers, query string, or API path is accepted.
- File paths are validated as relative paths; traversal segments, backslashes, empty segments, and `.git` paths are rejected.
- File reads are limited to five per call and pinned to one exact commit SHA: the supplied `commitSha`, when present, or the default-branch head SHA otherwise.
- API responses are limited to 1 MB, request timeouts to eight seconds, file size to 64 KiB, file text to 20,000 characters, tree output to 500 entries, workflow runs to 20, workflow jobs to 20, and workflow steps to 50 per job.
- Errors return bounded reason codes and HTTP status only; raw response bodies and credentials are not returned.
- The tool is static and read-only; it is not included in the dynamic write-tool gate because it has no state-changing operation.

## Verification

Automated tests verify fixed-host GET-only behavior, absence of Authorization headers, default-branch and explicitly requested SHA-pinned file reads, path traversal rejection, file-count limits, bounded tree output, workflow run limits and URL sanitization, workflow job and step limits, malformed job responses, and fail-closed behavior if the repository is not public.

The live acceptance test should call `metadata`, then `read_files` for `package.json` and `README.md`, and confirm both files report the same commit SHA as metadata. A successful tool call proves public repository read access only; it does not grant filesystem, shell, branch, commit, merge, workflow-dispatch, workflow-rerun, log-download, or deployment capability.

## Rate limits and costs

Unauthenticated GitHub REST API requests are subject to GitHub's public API rate limits. The tool does not retry, authenticate, or fall back to another provider. Rate-limit responses are surfaced as an HTTP status and the caller should pause. No paid service or new credential is introduced.
