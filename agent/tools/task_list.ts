import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { assertProductionTaskRuntime } from "../lib/task-runtime.mjs";
import { isScheduledOwnerWorkLoop } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
description:
    "List recent durable tasks and their authorization/status/checkpoint metadata. Use this to inspect progress across scheduled sessions. A task may run only if it is individually owner-approved or carries a goal_id and scope_id that match the Worker's active owner-approved goal registry, and the Worker confirms mission_authorized is false. Active goals include ebay-inventory-audit-development for products/ebay-inventory-audit/ and eve-digital-product-pipeline for products/digital-products/. The former first-$100 goal has been retired; old unapproved tasks relying on it are returned to proposed. A task that is merely proposed or carries only a legacy mission grant remains non-executable. Do not infer authorization from a task title or prior chat.",
  inputSchema: z.object({
    limit: z.number().int().min(1).max(50).default(20),
  }),
  async execute({ limit }) {
    assertProductionTaskRuntime();
    return memoryRequest("v1/tasks?limit=" + limit);
  },
});

// The scheduled worker must claim exactly one task first. Queue enumeration
// remains available to owner chat, but is intentionally hidden from this
// framework-owned schedule so a model loop cannot burn its turn on task_list.
export default defineDynamic(ctx => isScheduledOwnerWorkLoop(ctx) ? null : tool);
