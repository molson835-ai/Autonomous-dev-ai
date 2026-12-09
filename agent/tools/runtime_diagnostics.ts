import { defineTool } from "eve/tools";
import { z } from "zod";
import { canUseWriteTools, isExplicitReadOnlyTurn } from "../lib/tool-access";
import { probeGithubRepositoryAccess } from "../lib/github-readonly-preflight.mjs";
import { buildRuntimeDiagnostic, latestUserMessage, SOURCE_DEFINED_TOOL_NAMES } from "../lib/runtime-diagnostics.mjs";

export default defineTool({
  deferred: true,
description:
    "Read-only diagnostic of the current Eve session identity, owner verification, write-gate decision, source-defined tool inventory, and bounded GitHub credential/repository read access. GitHub probes run only for the verified owner during an explicitly read-only turn, use GET requests only, and never return or log the token. Does not verify GitHub write permissions or claim access to the effective live tool manifest.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const session = ctx.session;
    const principal = session.auth?.current ?? null;
    const ownerGithubId = process.env.OWNER_GITHUB_ID;
    // ToolContext.messages is the model input for this step and can include
    // prior conversation history. Evaluate only the newest user message so an
    // earlier read-only request cannot incorrectly govern a later turn.
    const currentUserMessage = latestUserMessage(ctx.messages);
    const readOnlyTurn = isExplicitReadOnlyTurn(currentUserMessage);
    const verifiedOwner = Boolean(
      principal?.authenticator === "github-owner" &&
      principal?.principalType === "user" &&
      ownerGithubId &&
      principal.principalId === ownerGithubId
    );
    const accessContext = {
      session: {
        auth: session.auth,
        schedule: (session as unknown as { schedule?: unknown }).schedule ?? null,
      },
      turn: { input: currentUserMessage },
    } as Parameters<typeof canUseWriteTools>[0];
    const writeToolsAllowed = canUseWriteTools(accessContext);

    const githubPreflight = verifiedOwner && readOnlyTurn
      ? await probeGithubRepositoryAccess({ token: process.env.EVE_GITHUB_REPO_TOKEN })
      : {
          credential: "not-inspected",
          authentication: "not-tested",
          githubLogin: null,
          repository: "molson835-ai/Autonomous-dev-ai",
          repositoryAccess: "not-tested",
          writePermission: "not-verifiable-with-read-only-requests",
          probesPerformed: [],
          status: verifiedOwner ? "not-run-requires-explicit-read-only-turn" : "not-run-owner-only",
        };

    return {
      ...buildRuntimeDiagnostic({
        principal,
        ownerGithubId,
        vercelEnv: process.env.VERCEL_ENV,
        readOnlyTurn,
        writeToolsAllowed,
        toolName: ctx.toolName,
      }),
      integrations: {
        probesPerformed: githubPreflight.probesPerformed,
        status: githubPreflight.status,
        githubRepositoryPreflight: githubPreflight,
        note: "GitHub checks use GET requests only. They verify token acceptance and repository read visibility, not Contents or Pull Requests write permission. No token value or raw GitHub error body is returned.",
      },
      toolRegistration: {
        ebayProjectWriteSourceDefined: SOURCE_DEFINED_TOOL_NAMES.includes("ebay_project_write"),
        effectiveRuntimeManifest: "unavailable-through-documented-ToolContext",
        dynamicWriteGateForThisTurn: writeToolsAllowed ? "allows" : "withheld",
        note: "The source definition and gate decision are observable; actual dynamic registration in this live runtime cannot be independently enumerated here.",
      },
    };
  },
});
