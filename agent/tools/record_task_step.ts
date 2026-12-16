import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
  description: "Persist one completed step in the durable journal for an actively running, authorized task. Supply task_id, a stable step_key for this logical step, a UUID idempotency_key, a concise completion summary, and optional evidence_refs. Reuse the same step_key and idempotency_key with identical content after an interrupted request; the Worker returns the existing record without counting it twice. Different content with an existing key is rejected. The journal is bounded by the task's existing max_steps, is separate from task claim/attempt counters, and updates the durable checkpoint. This records completed work only; do not mark a step complete until its output and any referenced artifact have been persisted and verified. Does not create artifacts, execute work, claim tasks, or change task status.",
  inputSchema: z.object({
    task_id: z.string().uuid(),
    step_key: z.string().trim().min(1).max(120),
    idempotency_key: z.string().uuid(),
    summary: z.string().trim().min(1).max(2000),
    evidence_refs: z.array(z.string().trim().min(1).max(500)).max(10).optional(),
  }).strict(),
  async execute(input) {
    try {
      const result = await memoryRequest<{
        stored: boolean;
        duplicate: boolean;
        completed_steps: number;
        step: { id: string; step_key: string; summary: string; evidence_refs: string[]; created_at: string };
      }>("v1/tasks/" + encodeURIComponent(input.task_id) + "/steps", {
        method: "POST",
        body: {
          step_key: input.step_key,
          idempotency_key: input.idempotency_key,
          summary: input.summary,
          ...(input.evidence_refs ? { evidence_refs: input.evidence_refs } : {}),
        },
      });
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "task_step_record_failed" };
    }
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
