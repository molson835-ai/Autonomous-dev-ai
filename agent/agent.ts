import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { wrapLanguageModel } from "ai";
import { defineAgent } from "eve";
import { createCloudflareNeuronGuard } from "./lib/cloudflare-neuron-guard";
import {
  isGeminiFreeTierFallbackEnabled, GEMINI_FREE_TIER_MODEL,
  isGroqFreeTierFallbackEnabled, GROQ_FREE_TIER_MODEL,
} from "./lib/gemini-fallback-policy.mjs";
import { env } from "node:process";
import {
  stripGeminiUnsupportedReasoningContent,
  preserveGeminiLateThoughtSignatures,
  summarizeGeminiRequestSignatures,
} from "./lib/gemini-request-compat.mjs";

const accountId = env.CLOUDFLARE_ACCOUNT_ID ?? "missing-account-id";
const apiToken = env.CLOUDFLARE_API_TOKEN ?? "missing-api-token";

const cloudflare = createOpenAICompatible({
  name: "cloudflare-workers-ai",
  baseURL: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
  apiKey: apiToken,
  includeUsage: true,
});

const geminiEnabled = isGeminiFreeTierFallbackEnabled({
  apiKey: env.GEMINI_API_KEY,
  enabled: env.GEMINI_FREE_TIER_ENABLED,
  billingAccountAttached: env.GEMINI_BILLING_ACCOUNT_ATTACHED,
});
const gemini = geminiEnabled
  ? createOpenAICompatible({
      name: "google-gemini-free-tier",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      apiKey: env.GEMINI_API_KEY!,
      includeUsage: true,
      // Gemini OpenAI compatibility rejects assistant reasoning_content. Remove
      // only that unsupported field; preserve tool-call extra_content signatures.
      fetch: async (input, init) => {
        const body = typeof init?.body === "string"
          ? stripGeminiUnsupportedReasoningContent(init.body)
          : init?.body;
        const requestProfile = summarizeGeminiRequestSignatures(typeof body === "string" ? body : {});
        if (requestProfile.assistantToolCalls > 0) {
          console.info("EVE_GEMINI_SIGNATURE_TRACE", {
            provider: "gemini",
            phase: "request",
            ...requestProfile,
          });
        }
        const response = await fetch(input, { ...init, body });
        return preserveGeminiLateThoughtSignatures(response, {
          onTelemetry: (responseProfile) => {
            console.info("EVE_GEMINI_SIGNATURE_TRACE", {
              provider: "gemini",
              phase: "response",
              ...responseProfile,
            });
          },
        });
      },
    })
  : undefined;
const geminiFallbackModel = gemini?.chatModel(GEMINI_FREE_TIER_MODEL);

// Production Agent Run telemetry recorded 71,883 uncached input tokens in a
// fresh first turn. Eve checks this cap before each subsequent model call, so
// a lower limit can stop the tool loop before task_transition closes the task.
// Allow several full-context tool turns, while keeping the cumulative session
// budget bounded relative to the 131,072 tokens available in the per-call context window.

// Groq is optional and disabled unless the owner explicitly enables it after
// verifying the account remains on the Free plan. Never configure billing.
const groqEnabled = isGroqFreeTierFallbackEnabled({
  apiKey: env.GROQ_API_KEY,
  enabled: env.GROQ_FREE_TIER_ENABLED,
  billingAccountAttached: env.GROQ_BILLING_ACCOUNT_ATTACHED,
});
const groq = groqEnabled
  ? createOpenAICompatible({
      name: "groq-free-tier",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: env.GROQ_API_KEY!,
      includeUsage: true,
    })
  : undefined;
const groqFallbackModel = groq?.chatModel(GROQ_FREE_TIER_MODEL);

const MAX_SESSION_INPUT_TOKENS = 400_000;
const MAX_SESSION_OUTPUT_TOKENS = 4_000;

export default defineAgent({
  defaultTools: false,
  tool: false,
  model: wrapLanguageModel({
    model: cloudflare.chatModel("@cf/zai-org/glm-4.7-flash"),
    middleware: createCloudflareNeuronGuard(geminiFallbackModel, groqFallbackModel),
  }),
  modelContextWindowTokens: 131_072,
  limits: {
    sessionUsage: ({ window }) =>
      window.inputTokens - window.cacheReadTokens >= MAX_SESSION_INPUT_TOKENS ||
      window.outputTokens >= MAX_SESSION_OUTPUT_TOKENS,
  },
});
