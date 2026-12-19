import { isLocalNeuronBudgetFallback } from "./gemini-fallback-policy.mjs";
import { summarizeModelInput } from "./model-input-profile.mjs";
import { ALL_SPECIAL_TOKENS, countTokens } from "gpt-tokenizer/model/gpt-oss-120b";

let groqCircuitOpenUntil = 0;

// Groq's reported 8k TPM ceiling applies to the complete request, not just the
// latest user message. Keep a conservative local ceiling to leave room for
// provider-side framing and output tokens. This is a preflight guard, not
// conversation compaction: oversized requests stop instead of being retried.
export const GROQ_SAFE_REQUEST_TOKEN_BUDGET = 6_000;
export function estimateRequestTokens(params) {
  try {
    const serialized = JSON.stringify(params ?? {});
    if (typeof serialized !== "string") return null;

    // Tokenize the complete serialized SDK request with the exact
    // o200k_harmony vocabulary used by gpt-oss-120b. Counting the whole
    // payload includes message text, tool schemas, and other request fields.
    const payloadTokens = countTokens(serialized, {
      allowedSpecial: ALL_SPECIAL_TOKENS,
    });
    if (!Number.isSafeInteger(payloadTokens) || payloadTokens < 0) return null;

    // The SDK payload is not Groq's final chat serialization. Add headroom for
    // provider-side message/tool framing and representation differences.
    // This remains a conservative preflight estimate, not provider usage data.
    const messageCount = Array.isArray(params?.prompt) ? params.prompt.length : 0;
    const toolCount = Array.isArray(params?.tools) ? params.tools.length : 0;
    const framingReserve = 16 + (messageCount * 4) + (toolCount * 12);
    return Math.ceil(payloadTokens * 1.2) + framingReserve;
  } catch {
    return null;
  }
}

/**
 * Counts Gemini thought-signature metadata at the fallback boundary without
 * recording signature values, prompts, or tool inputs.
 */
export function summarizeActiveTurnToolCalls(params) {
  const prompt = Array.isArray(params?.prompt) ? params.prompt : [];
  let lastUserIndex = -1;
  for (let index = prompt.length - 1; index >= 0; index--) {
    if (prompt[index]?.role === "user") {
      lastUserIndex = index;
      break;
    }
  }
  const activeTurnPrompt = lastUserIndex >= 0 ? prompt.slice(lastUserIndex) : prompt;
  const calls = activeTurnPrompt.flatMap(message =>
    message?.role === "assistant" && Array.isArray(message.content)
      ? message.content.filter(part => part?.type === "tool-call")
      : [],
  );
  const signedCalls = calls.filter(part =>
    Object.values(part.providerOptions ?? {}).some(options =>
      typeof options?.thoughtSignature === "string" && options.thoughtSignature.length > 0,
    ),
  );
  return {
    assistantToolCalls: calls.length,
    signedAssistantToolCalls: signedCalls.length,
  };
}

export function summarizeGeminiPromptSignatures(params) {
  const calls = (Array.isArray(params?.prompt) ? params.prompt : []).flatMap(message =>
    message?.role === "assistant" && Array.isArray(message.content)
      ? message.content.filter(part => part?.type === "tool-call")
      : [],
  );
  const signedCalls = calls.filter(part =>
    Object.values(part.providerOptions ?? {}).some(options =>
      typeof options?.thoughtSignature === "string" && options.thoughtSignature.length > 0,
    ),
  );
  return {
    assistantToolCalls: calls.length,
    signedAssistantToolCalls: signedCalls.length,
  };
}

export function createGeminiFallbackError(cause) {
  const error = new Error("EVE's Gemini free-tier fallback failed. Model work is paused.");
  error.name = "EVEGeminiFallbackError";
  error.cause = cause;
  return error;
}

function providerFailureClass(error) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.cause?.status ?? 0);
  const code = String(error?.code ?? error?.cause?.code ?? "");
  const message = [error?.message, error?.cause?.message, code].filter(Boolean).join(" ");
  if (status === 429 || /rate.?limit|too many requests|resource exhausted|quota exceeded/i.test(message)) return "quota";
  if (status === 408 || status >= 500 || /timeout|timed out|temporar|network|connection reset|fetch failed|service unavailable/i.test(message)) return "transient";
  return "permanent";
}

function createPausedError(message, cause) {
  const error = new Error(message);
  error.name = "EVEProviderFallbackError";
  error.cause = cause;
  return error;
}

async function runProviderRequest({ provider, model, params, mode }) {
  const startedAt = Date.now();
  const phase = mode === "stream" ? "stream_setup" : "generate_complete";
  try {
    const result = mode === "generate"
      ? await model.doGenerate(params)
      : await model.doStream(params);
    console.info("EVE_MODEL_PROVIDER_TIMING", {
      provider,
      operation: mode,
      phase,
      duration_ms: Math.max(0, Date.now() - startedAt),
      outcome: "returned",
    });
    return result;
  } catch (error) {
    console.warn("EVE_MODEL_PROVIDER_TIMING", {
      provider,
      operation: mode,
      phase,
      duration_ms: Math.max(0, Date.now() - startedAt),
      outcome: "failed",
    });
    throw error;
  }
}

/**
 * Cloudflare remains primary. Gemini is the first free fallback, and Groq is
 * called once only after an eligible Gemini quota/transient failure. No loops.
 */
export async function reserveOrRunWithGeminiFallback({
  reserve, fallbackModel, secondaryFallbackModel, params, mode, onFallback, onSecondaryFallback,
}) {
  if (mode !== "generate" && mode !== "stream") throw new TypeError("Unsupported fallback operation.");

  // Provider affinity is derived only from this request's active user turn.
  // No module-global or session-shared state is used, so concurrent sessions
  // cannot inherit one another's provider selection.
  const turnProfile = summarizeActiveTurnToolCalls(params);
  if (turnProfile.assistantToolCalls > 0 && turnProfile.signedAssistantToolCalls > 0) {
    if (turnProfile.signedAssistantToolCalls !== turnProfile.assistantToolCalls) {
      throw createPausedError(
        "EVE detected mixed-provider tool-call history in the active user turn. Work is paused rather than replaying unsigned tool calls to Gemini.",
      );
    }
    if (!fallbackModel) {
      throw createPausedError(
        "EVE cannot continue this turn with its pinned Gemini provider. Work is paused; no provider switch will be attempted.",
      );
    }
    console.info("EVE_MODEL_PROVIDER_PINNED", {
      provider: "gemini",
      reason: "signed_tool_call_in_active_user_turn",
      ...turnProfile,
    });
    try {
      const result = await runProviderRequest({ provider: "gemini", model: fallbackModel, params, mode });
      return { kind: "fallback", provider: "gemini", result };
    } catch (geminiError) {
      throw createGeminiFallbackError(geminiError);
    }
  }

  if (turnProfile.assistantToolCalls > 0) {
    // Unsigned tool calls have no Gemini thought-signature dependency. Keep
    // Cloudflare primary, but if its local reservation is exhausted, permit
    // the explicitly enabled, preflight-bounded Groq fallback directly.
    // Never route unsigned tool history through Gemini.
    try {
      return { kind: "primary", reservationId: await reserve() };
    } catch (error) {
      if (!isLocalNeuronBudgetFallback(error)) throw error;
      if (!secondaryFallbackModel || Date.now() < groqCircuitOpenUntil) {
        throw createPausedError(
          "EVE's Cloudflare primary is unavailable after an assistant tool call and Groq is not eligible. Work is paused.",
          error,
        );
      }
      const estimatedTokens = estimateRequestTokens(params);
      if (estimatedTokens === null || estimatedTokens > GROQ_SAFE_REQUEST_TOKEN_BUDGET) {
        const profile = summarizeModelInput(params);
        const serializedChars = (() => {
          try { return JSON.stringify(params ?? {}).length; }
          catch { return null; }
        })();
        // Numeric-only diagnostics: never log prompt text, tool names/descriptions,
        // schemas, arguments, signatures, or user/tool-result content.
        console.warn("EVE_GROQ_PREFLIGHT_BLOCKED", {
          estimated_request_tokens: estimatedTokens,
          safe_request_token_budget: GROQ_SAFE_REQUEST_TOKEN_BUDGET,
          serialized_request_chars: serializedChars,
          ...profile,
          ...turnProfile,
        });
        const breakdown = " [system_chars=" + profile.system_content_chars
          + ", conversation_chars=" + profile.conversation_content_chars
          + ", tools=" + profile.tool_count
          + ", tool_schema_chars=" + profile.tool_schema_chars
          + ", assistant_tool_calls=" + turnProfile.assistantToolCalls
          + ", signed_assistant_tool_calls=" + turnProfile.signedAssistantToolCalls + "]";
        throw createPausedError(
          estimatedTokens === null
            ? "EVE paused before Groq because the request size could not be measured safely." + breakdown + " No Groq request was sent."
            : "EVE paused before Groq because the request is estimated at " + estimatedTokens
              + " tokens, above the safe " + GROQ_SAFE_REQUEST_TOKEN_BUDGET
              + "-token request budget." + breakdown + " No Groq request was sent.",
          error,
        );
      }
      onSecondaryFallback?.({
        reason: "local_neuron_budget_reached",
        estimatedTokens,
        from: "cloudflare",
      });
      try {
        const result = await runProviderRequest({ provider: "groq", model: secondaryFallbackModel, params, mode });
        return { kind: "fallback", provider: "groq", result };
      } catch (groqError) {
        const groqFailure = providerFailureClass(groqError);
        if (groqFailure === "quota") groqCircuitOpenUntil = Date.now() + 24 * 60 * 60 * 1000;
        else if (groqFailure === "transient") groqCircuitOpenUntil = Date.now() + 5 * 60 * 1000;
        throw createPausedError(
          "EVE's Groq free-tier fallback failed. Work is paused; no Gemini or paid provider will be attempted.",
          groqError,
        );
      }
    }
  }

  try {
    return { kind: "primary", reservationId: await reserve() };
  } catch (error) {
    if (!fallbackModel || !isLocalNeuronBudgetFallback(error)) throw error;
    if (mode !== "generate" && mode !== "stream") throw new TypeError("Unsupported fallback operation.");
    onFallback?.();
    const signatureProfile = summarizeGeminiPromptSignatures(params);
    if (signatureProfile.assistantToolCalls > 0) {
      // Numeric-only evidence at the model boundary; never log signatures or content.
      console.info("EVE_GEMINI_PROMPT_SIGNATURE_PROFILE", signatureProfile);
    }
    let result;
    try {
      result = await runProviderRequest({ provider: "gemini", model: fallbackModel, params, mode });
      return { kind: "fallback", provider: "gemini", result };
    } catch (geminiError) {
      const failure = providerFailureClass(geminiError);
      if (!secondaryFallbackModel) throw createGeminiFallbackError(geminiError);
      if (failure === "permanent" || Date.now() < groqCircuitOpenUntil) {
        throw createPausedError("EVE's free model fallbacks are unavailable. Work is paused; no retry or paid provider will be attempted.", geminiError);
      }
      const estimatedTokens = estimateRequestTokens(params);
      if (estimatedTokens === null || estimatedTokens > GROQ_SAFE_REQUEST_TOKEN_BUDGET) {
        const profile = summarizeModelInput(params);
        const serializedChars = (() => {
          try { return JSON.stringify(params ?? {}).length; }
          catch { return null; }
        })();
        // Emit numeric-only diagnostics. Never log prompt text, tool descriptions,
        // schemas, or user/tool-result content when the preflight blocks a request.
        console.warn("EVE_GROQ_PREFLIGHT_BLOCKED", {
          estimated_request_tokens: estimatedTokens,
          safe_request_token_budget: GROQ_SAFE_REQUEST_TOKEN_BUDGET,
          serialized_request_chars: serializedChars,
          ...profile,
        });
        const breakdown = " [system_chars=" + profile.system_content_chars
          + ", conversation_chars=" + profile.conversation_content_chars
          + ", tools=" + profile.tool_count
          + ", tool_schema_chars=" + profile.tool_schema_chars + "]";
        const message = estimatedTokens === null
          ? "EVE paused before Groq because the request size could not be measured safely. No Groq request was sent."
          : "EVE paused before Groq because the request is estimated at " + estimatedTokens
            + " tokens, above the safe " + GROQ_SAFE_REQUEST_TOKEN_BUDGET
            + "-token request budget." + breakdown + " No Groq request was sent.";
        throw createPausedError(message, geminiError);
      }
      onSecondaryFallback?.({ reason: failure, estimatedTokens });
      try {
        result = await runProviderRequest({ provider: "groq", model: secondaryFallbackModel, params, mode });
        return { kind: "fallback", provider: "groq", result };
      } catch (groqError) {
        const groqFailure = providerFailureClass(groqError);
        // Groq's 429 means a provider/org quota was reached. Open a local
        // circuit for 24h; transient outages get a short 5m cool-off.
        if (groqFailure === "quota") groqCircuitOpenUntil = Date.now() + 24 * 60 * 60 * 1000;
        else if (groqFailure === "transient") groqCircuitOpenUntil = Date.now() + 5 * 60 * 1000;
        throw createPausedError("EVE's free model fallbacks are unavailable. Work is paused; no retry or paid provider will be attempted.", groqError);
      }
    }
  }
}
