# Read-only runtime diagnostics

The `runtime_diagnostics` tool is a read-only inspection of the active Eve execution context.

It reports:
- Current caller authentication metadata and whether the immutable configured GitHub owner ID matches. Caller and owner IDs are never returned.
- The current interactive turn's stateful-tool gate decision, including explicit read-only precedence and the Production environment requirement.
- The repository-maintained source-defined tool list and the tools wrapped in the session write gate.
- A bounded GitHub credential preflight for the exact repository `molson835-ai/Autonomous-dev-ai`, but only when invoked by the verified GitHub owner during an explicitly read-only turn.
- The exact verification boundary for the live runtime manifest and GitHub write permissions.

## GitHub preflight behavior

The preflight:
- Checks only whether `EVE_GITHUB_REPO_TOKEN` is present and has a plausible length. It never returns, logs, or persists the value.
- Makes two HTTPS GitHub API GET requests: `GET /user` and `GET /repos/molson835-ai/Autonomous-dev-ai`.
- Reports the authenticated GitHub login, whether GitHub accepted the credential, and whether the exact repository is readable.
- Returns sanitized status classifications only; raw response bodies and credential material are discarded.
- Uses a fixed GitHub API host and repository, redirects disabled, an eight-second timeout, and a 64 KiB response limit.
- Does not create branches, commits, files, pull requests, or other GitHub resources.

A successful result proves that GitHub accepted the token for read requests and that the exact repository is visible. It does **not** prove Contents: write or Pull Requests: write permission. Those permissions cannot be verified conclusively by these read-only requests; testing them would require an actual write, which this diagnostic deliberately does not perform.

## Important limits

The documented Eve `ToolContext` exposes the current session, auth principal, messages, and invoked tool name. Because `ctx.messages` is the model input for this step and can include conversation history, the diagnostic selects only the newest user message when evaluating the current-turn read-only instruction. A regression test confirms that an older read-only request does not incorrectly govern a later turn. It does not document an accessor for enumerating the effective tool registry after dynamic resolution. Therefore this tool reports the live manifest as unavailable rather than presenting source filenames as live-registered tools.

The diagnostic reports that the `ebay_project_write` source definition exists and reports the current dynamic write-gate decision. It cannot independently prove that the effective live runtime registered that dynamic tool. A successful invocation of `ebay_project_write` itself would prove registration, but may perform a write and is intentionally not used as a diagnostic.

The source-defined inventory is maintained explicitly and tested against the actual `agent/tools/` directory. The inventory is not proof of runtime registration.

## Verification sequence

1. Deploy only after a separate owner approval.
2. Invoke `runtime_diagnostics` from the authenticated owner session with an explicitly read-only prompt.
3. Confirm `verifiedGithubOwner=true`, `explicitReadOnlyTurn=true`, and `statefulToolsAllowedForThisTurn=false`.
4. Confirm `githubRepositoryPreflight.status=read-only-preflight-passed`, the expected GitHub login, and `repositoryAccess=confirmed`.
5. Treat GitHub write permission and the effective dynamic tool manifest as unverified. Do not infer either from a successful GET.
6. Do not invoke `ebay_project_write` as part of this read-only preflight.
