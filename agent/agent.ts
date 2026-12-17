import { defineAgent } from "eve";
import { createEveModel, EVE_MODEL_CONTEXT_WINDOW_TOKENS } from "./lib/eve-model";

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
