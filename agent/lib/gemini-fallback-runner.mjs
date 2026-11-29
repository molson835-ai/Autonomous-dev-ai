import { isLocalNeuronBudgetFallback } from "./gemini-fallback-policy.mjs";

let groqCircuitOpenUntil = 0;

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

/**
 * Cloudflare remains primary. Gemini is the first free fallback, and Groq is
 * called once only after an eligible Gemini quota/transient failure. No loops.
 */
export async function reserveOrRunWithGeminiFallback({
  reserve, fallbackModel, secondaryFallbackModel, params, mode, onFallback, onSecondaryFallback,
}) {
  try {
    return { kind: "primary", reservationId: await reserve() };
  } catch (error) {
    if (!fallbackModel || !isLocalNeuronBudgetFallback(error)) throw error;
    if (mode !== "generate" && mode !== "stream") throw new TypeError("Unsupported fallback operation.");
    onFallback?.();
    let result;
    try {
      result = mode === "generate"
        ? await fallbackModel.doGenerate(params)
        : await fallbackModel.doStream(params);
      return { kind: "fallback", provider: "gemini", result };
    } catch (geminiError) {
      const failure = providerFailureClass(geminiError);
      if (!secondaryFallbackModel) throw createGeminiFallbackError(geminiError);
      if (failure === "permanent" || Date.now() < groqCircuitOpenUntil) {
        throw createPausedError("EVE's free model fallbacks are unavailable. Work is paused; no retry or paid provider will be attempted.", geminiError);
      }
      onSecondaryFallback?.({ reason: failure });
      try {
        result = mode === "generate"
          ? await secondaryFallbackModel.doGenerate(params)
          : await secondaryFallbackModel.doStream(params);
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
