import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";
import { isAuthorizedDigitalProductTask, runProductWorkspaceWrite } from "../lib/product-workspace-write.mjs";

const taskId = z.string().uuid();
const sha = z.string().regex(/^[a-f0-9]{40}$/i);
const tool = defineTool({
  deferred: true,
description:
    "Restricted GitHub workspace for a currently running task in the exact server-authorized Eve digital-product pipeline. Every action requires the running task UUID and re-reads that task from the authenticated memory Worker. Only goal eve-digital-product-pipeline, scope eve_digital_product_pipeline, approved_scope exactly products/digital-products/, an allowlisted internal task type, running status, and mission_authorized=false pass. Fixed repository molson835-ai/Autonomous-dev-ai. Branches only eve/digital-products/<slug>; text files only under products/digital-products/; every write uses an expected SHA; pull requests are draft-only to main. Cannot access other paths or repositories, write main, merge, deploy, run shell commands, contact customers, publish offers, or perform financial actions.",
  inputSchema: z.discriminatedUnion("action", [
    z.object({ action: z.literal("create_branch"), taskId, branchName: z.string().min(1).max(100), expectedBaseSha: sha }).strict(),
    z.object({ action: z.literal("write_file"), taskId, branchName: z.string().min(1).max(100), path: z.string().min(1).max(240), content: z.string().min(1).max(65536), message: z.string().trim().min(5).max(120), expectedHeadSha: sha }).strict(),
    z.object({ action: z.literal("open_pull_request"), taskId, branchName: z.string().min(1).max(100), expectedHeadSha: sha, title: z.string().trim().min(5).max(120), body: z.string().max(5000).optional() }).strict(),
  ]),
  async execute(input) {
    const lookup = await memoryRequest<{ task?: Record<string, unknown> | null }>("v1/tasks/" + encodeURIComponent(input.taskId));
    if (!isAuthorizedDigitalProductTask(lookup?.task)) {
      return { error: "active_digital_product_task_required" };
    }
    const { taskId: _taskId, ...writeInput } = input;
    return runProductWorkspaceWrite(writeInput, process.env.EVE_GITHUB_REPO_TOKEN);
  },
});
export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
