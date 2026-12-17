import { defineAgent } from "eve";
import { createEveModel, EVE_MODEL_CONTEXT_WINDOW_TOKENS } from "./lib/eve-model";

// Production Agent Run telemetry recorded 71,883 uncached input tokens in a
// fresh first turn. Keep the existing cumulative session budget so a lower
// cap cannot strand a bounded task before its task_transition closeout.
// The model's per-call context window remains 131,072 tokens.
const MAX_SESSION_INPUT_TOKENS = 400_000;
const MAX_SESSION_OUTPUT_TOKENS = 4_000;

export default defineAgent({
  defaultTools: false,
  // Only declared, scoped specialists are available for delegation.
  tool: false,
  model: createEveModel(),
  modelContextWindowTokens: EVE_MODEL_CONTEXT_WINDOW_TOKENS,
  limits: {
    sessionUsage: ({ window }) =>
      window.inputTokens - window.cacheReadTokens >= MAX_SESSION_INPUT_TOKENS ||
      window.outputTokens >= MAX_SESSION_OUTPUT_TOKENS,
  },
});
