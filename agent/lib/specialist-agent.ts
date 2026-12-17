import { defineAgent } from "eve";
import { createEveModel, EVE_MODEL_CONTEXT_WINDOW_TOKENS } from "./eve-model";

const MAX_SPECIALIST_INPUT_TOKENS = 40_000;
const MAX_SPECIALIST_OUTPUT_TOKENS = 2_000;

/** Specialists use the same guarded model, with bounded sessions and no default tools. */
export function defineSpecialistAgent(description: string) {
  return defineAgent({
    description,
    defaultTools: false,
    tool: "deferred",
    model: createEveModel(),
    modelContextWindowTokens: EVE_MODEL_CONTEXT_WINDOW_TOKENS,
    limits: {
      sessionUsage: ({ window }) =>
        window.inputTokens - window.cacheReadTokens >= MAX_SPECIALIST_INPUT_TOKENS ||
        window.outputTokens >= MAX_SPECIALIST_OUTPUT_TOKENS,
    },
  });
}
