import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { wrapLanguageModel } from "ai";
import { env } from "node:process";
import { createCloudflareNeuronGuard } from "./cloudflare-neuron-guard";
import { isGeminiFreeTierFallbackEnabled, GEMINI_FREE_TIER_MODEL, isGroqFreeTierFallbackEnabled, GROQ_FREE_TIER_MODEL } from "./gemini-fallback-policy.mjs";
import { stripGeminiUnsupportedReasoningContent, preserveGeminiLateThoughtSignatures, summarizeGeminiRequestSignatures } from "./gemini-request-compat.mjs";
import { stripUnsupportedAssistantReasoningContent } from "./openai-compatible-request-compat.mjs";

const cloudflare = createOpenAICompatible({
  name: "cloudflare-workers-ai",
  baseURL: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID ?? "missing-account-id"}/ai/v1`,
  apiKey: env.CLOUDFLARE_API_TOKEN ?? "missing-api-token",
  includeUsage: true,
  fetch: async (input, init) => {
    const body = typeof init?.body === "string"
      ? stripUnsupportedAssistantReasoningContent(init.body)
      : init?.body;
    return fetch(input, { ...init, body });
  },
});
const geminiEnabled = isGeminiFreeTierFallbackEnabled({
  apiKey: env.GEMINI_API_KEY, enabled: env.GEMINI_FREE_TIER_ENABLED,
  billingAccountAttached: env.GEMINI_BILLING_ACCOUNT_ATTACHED,
});
const gemini = geminiEnabled ? createOpenAICompatible({
  name: "google-gemini-free-tier",
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
  apiKey: env.GEMINI_API_KEY!, includeUsage: true,
  fetch: async (input, init) => {
    const body = typeof init?.body === "string" ? stripGeminiUnsupportedReasoningContent(init.body) : init?.body;
    const profile = summarizeGeminiRequestSignatures(typeof body === "string" ? body : {});
    if (profile.assistantToolCalls > 0) console.info("EVE_GEMINI_SIGNATURE_TRACE", { provider: "gemini", phase: "request", ...profile });
    const response = await fetch(input, { ...init, body });
    return preserveGeminiLateThoughtSignatures(response, { onTelemetry: p => console.info("EVE_GEMINI_SIGNATURE_TRACE", { provider: "gemini", phase: "response", ...p }) });
  },
}) : undefined;
const geminiFallbackModel = gemini?.chatModel(GEMINI_FREE_TIER_MODEL);
const groqEnabled = isGroqFreeTierFallbackEnabled({
  apiKey: env.GROQ_API_KEY, enabled: env.GROQ_FREE_TIER_ENABLED,
  billingAccountAttached: env.GROQ_BILLING_ACCOUNT_ATTACHED,
});
const groq = groqEnabled ? createOpenAICompatible({
  name: "groq-free-tier", baseURL: "https://api.groq.com/openai/v1",
  apiKey: env.GROQ_API_KEY!, includeUsage: true,
}) : undefined;
const groqFallbackModel = groq?.chatModel(GROQ_FREE_TIER_MODEL);

export const EVE_MODEL_CONTEXT_WINDOW_TOKENS = 131_072;
/** Root and specialist calls share the exact existing provider and quota guard. */
export function createEveModel() {
  return wrapLanguageModel({
    model: cloudflare.chatModel("@cf/zai-org/glm-4.7-flash"),
    middleware: createCloudflareNeuronGuard(geminiFallbackModel, groqFallbackModel),
  });
}
