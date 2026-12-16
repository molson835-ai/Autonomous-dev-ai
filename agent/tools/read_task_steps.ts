import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";

const tool = defineTool({
  deferred: true,
  description: "Read the durable completed-step journal for an authorized task before resuming interrupted work. Supply task_id. Returns ordered step keys, summaries, evidence references, timestamps, and completed_steps. The journal is authoritative for which steps were durably recorded; task.step_count remains a separate claim/progress budget counter. Compare journal entries with the task checkpoint and artifact library before repeating work. Read-only: does not claim, modify, or transition the task.",
  inputSchema: z.object({ task_id: z.string().uuid() }).strict(),
  async execute(input) {
    try {
      return await memoryRequest<{
        task_id: string;
        completed_steps: number;
        steps: Array<{ id: string; step_key: string; summary: string; evidence_refs: string[]; created_at: string }>;
      }>("v1/tasks/" + encodeURIComponent(input.task_id) + "/steps");
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "task_step_journal_read_failed" };
    }
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
