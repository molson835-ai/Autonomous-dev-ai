import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { assertProductionTaskRuntime } from "../lib/task-runtime.mjs";
import { canUseTaskLifecycleTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
description:
    "Create a bounded durable task. A verified owner requests work inside the exact active goal; for the exact active eBay inventory-audit or digital-product pipeline goal, the Worker validates the goal ID, allowed task type, server-owned scope ID, and exact project path, then creates the task as queued with owner_approved=false and mission_authorized=false, assigns an immediate next_run_at for approved-goal tasks, and schedules its Durable Object wake-up. The optional only_if_idle flag is restricted to the digital-product pipeline and atomically refuses creation while the queue is paused or any eligible task is queued, waiting, or running, or the shared neuron quota guard is blocked. This existing owner-approved goal authorization does not require a second Owner Console approval. The digital-product pipeline allows only research, planning, development, testing, documentation, and maintenance tasks, with approved_scope exactly products/digital-products/. The retired first-$100 goal ID is rejected. Eve prepares evidence and deliverables for owner review. The owner alone handles every customer-facing and commercial action. Customer contact, outreach, publication, sales execution, support, fulfillment, and external operations are not authorized task types. Standalone artifact tools persist HTML and CSV; registered deterministic product-package generators also support independently verified XLSX workbooks and original SVG poster-collection ZIPs for private owner download. Do not claim other formats without a verified generator. A goal ID or task type never grants account access, payment handling, purchases, spending, paid services, financial commitments, or unsupported external actions. Tasks outside an active owner-approved goal remain proposed for owner review. A request targeting either approved project path must include its matching goal_id; omitting the goal ID for an approved project path is rejected rather than silently downgraded to owner_review_required.",
  inputSchema: z.object({
    idempotency_key: z.string().trim().min(8).max(200),
    task_type: z.string().trim().min(3).max(80),
    title: z.string().trim().min(3).max(200),
    goal: z.string().trim().min(3).max(1000),
    approved_scope: z.string().trim().min(3).max(2000),
    goal_id: z.enum(["ebay-inventory-audit-development", "eve-digital-product-pipeline"]).optional(),
    only_if_idle: z.boolean().optional(),
  }),
  async execute(input) {
    assertProductionTaskRuntime();
    return memoryRequest("v1/tasks", { method: "POST", body: input });
  },
});

export default defineDynamic(ctx => canUseTaskLifecycleTools(ctx) ? tool : null);
