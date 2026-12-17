import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { assertProductionTaskRuntime } from "../lib/task-runtime.mjs";
import { canUseWriteTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
  description:
    "Read-only summary of Eve's durable task queue. Returns queue_paused, quota_blocked, running_tasks, queued_tasks, and pending_tasks (queued or waiting eligible tasks across the approved goals and individually owner-approved general tasks). Use before the daily autonomous bootstrap. If paused, stop. If running or pending work exists, do not create another project. It does not expose task titles, checkpoints, personal data, or secrets.",
  inputSchema: z.object({}).strict(),
  async execute() {
    assertProductionTaskRuntime();
    return memoryRequest("v1/tasks/queue-status");
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
