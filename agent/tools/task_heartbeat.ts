import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { assertProductionTaskRuntime } from "../lib/task-runtime.mjs";
import { canUseTaskLifecycleTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
description:
    "Refresh the execution lease for a task that is actively running and either individually owner-approved or authorized by the server's exact active goal registry. Call periodically during long-running work (at least every 10 minutes). This does not approve, resume, or change the scope of a task.",
  inputSchema: z.object({ id: z.string().uuid() }),
  async execute({ id }) {
    assertProductionTaskRuntime();
    return memoryRequest("v1/tasks/" + encodeURIComponent(id) + "/heartbeat", {
      method: "POST",
      body: {},
    });
  },
});

export default defineDynamic(ctx => canUseTaskLifecycleTools(ctx) ? tool : null);
