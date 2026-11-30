import { NextResponse } from "next/server";
import { getVerifiedOwnerLogin, isSameOriginRequest } from "@/lib/owner-github";
import { reserveOrRunWithGeminiFallback } from "../../../../../../agent/lib/gemini-fallback-runner.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL_ID = "openai/gpt-oss-120b";
const REQUEST_TIMEOUT_MS = 8_000;
const MIN_PROBE_INTERVAL_MS = 60_000;
let lastProbeAt = 0;

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export async function GET(request: Request) {
  if (request.headers.has("origin") && !isSameOriginRequest(request)) {
    return respond({ provider: "groq", status: "origin_not_allowed" }, 403);
  }
  if (!(await getVerifiedOwnerLogin())) {
    return respond({ provider: "groq", status: "owner_authentication_required" }, 401);
  }
  if (process.env.VERCEL_ENV !== "production") {
    return respond({ provider: "groq", status: "production_only" }, 409);
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey?.trim()) return respond({ provider: "groq", status: "api_key_missing" }, 503);
  if (process.env.GROQ_FREE_TIER_ENABLED !== "true") {
    return respond({ provider: "groq", status: "provider_disabled" }, 409);
  }
  if (process.env.GROQ_BILLING_ACCOUNT_ATTACHED !== "false") {
    return respond({ provider: "groq", status: "free_tier_safety_guard_blocked" }, 409);
  }

  const now = Date.now();
  if (now - lastProbeAt < MIN_PROBE_INTERVAL_MS) {
    return respond({ provider: "groq", status: "diagnostic_rate_limited" }, 429);
  }
  lastProbeAt = now;

  let secondaryFallbackSelected = false;
  const syntheticGeminiQuotaError = Object.assign(
    new Error("Synthetic Gemini 429 used only to exercise the fallback branch."),
    { status: 429 },
  );
  const groqModel = {
    async doGenerate() {
      let upstream: Response;
      try {
        upstream = await fetch(GROQ_CHAT_URL, {
          method: "POST",
          headers: {
            authorization: "Bearer " + apiKey,
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({
            model: GROQ_MODEL_ID,
            messages: [{ role: "user", content: "Reply with the single word OK." }],
            max_completion_tokens: 256,
            reasoning_effort: "low",
            include_reasoning: false,
            temperature: 0,
            stream: false,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        const timedOut = error instanceof Error
          && (error.name === "TimeoutError" || error.name === "AbortError");
        throw Object.assign(new Error("Groq inference transport failed."), {
          diagnosticCategory: timedOut ? "timeout" : "network_failure",
        });
      }
      if (!upstream.ok) {
        throw Object.assign(new Error("Groq inference request failed."), {
          status: upstream.status,
          diagnosticCategory: upstream.status === 429 ? "provider_quota_or_rate_limited" : "provider_http_error",
        });
      }
      let payload: unknown;
      try {
        payload = await upstream.json();
      } catch {
        throw Object.assign(new Error("Groq returned an invalid response."), {
          diagnosticCategory: "invalid_provider_response",
        });
      }
      const choices = payload && typeof payload === "object" && "choices" in payload && Array.isArray(payload.choices)
        ? payload.choices
        : [];
      const first = choices[0];
      const content = first && typeof first === "object" && "message" in first
        && first.message && typeof first.message === "object" && "content" in first.message
        ? first.message.content
        : null;
      if (typeof content !== "string" || !content.trim()) {
        throw Object.assign(new Error("Groq returned no text content."), {
          diagnosticCategory: "invalid_provider_response",
        });
      }
      const usage = payload && typeof payload === "object" && "usage" in payload
        && payload.usage && typeof payload.usage === "object"
        ? payload.usage
        : null;
      return { usage };
    },
  };

  try {
    // This intentionally simulates Gemini's eligible 429; it does not call
    // Gemini or consume Gemini quota. The real Groq inference is one fixed,
    // minimal synthetic prompt, with no user conversation data.
    const decision = await reserveOrRunWithGeminiFallback({
      reserve: async () => {
        throw Object.assign(new Error("Synthetic local budget reached."), {
          name: "EVEQuotaReservationError",
          reason_code: "local_neuron_budget_reached",
        });
      },
      fallbackModel: {
        async doGenerate() { throw syntheticGeminiQuotaError; },
        async doStream() { throw syntheticGeminiQuotaError; },
      } as never,
      secondaryFallbackModel: groqModel as never,
      params: {} as never,
      mode: "generate",
      onSecondaryFallback: () => { secondaryFallbackSelected = true; },
    });

    if (decision.kind !== "fallback" || decision.provider !== "groq" || !secondaryFallbackSelected) {
      return respond({ provider: "groq", model: GROQ_MODEL_ID, status: "fallback_path_not_selected" }, 502);
    }

    const usage = decision.result?.usage as { prompt_tokens?: unknown; completion_tokens?: unknown } | undefined;
    return respond({
      provider: "groq",
      model: GROQ_MODEL_ID,
      status: "inference_succeeded",
      fallback_path: "synthetic_local_budget_to_gemini_429_to_groq",
      prompt_tokens: typeof usage?.prompt_tokens === "number" && Number.isSafeInteger(usage.prompt_tokens) ? usage.prompt_tokens : null,
      completion_tokens: typeof usage?.completion_tokens === "number" && Number.isSafeInteger(usage.completion_tokens) ? usage.completion_tokens : null,
      checked_at: new Date().toISOString(),
    });
  } catch (error) {
    const cause = error && typeof error === "object" && "cause" in error
      ? (error as { cause?: unknown }).cause
      : undefined;
    const providerStatus = cause && typeof cause === "object" && "status" in cause
      ? (cause as { status?: unknown }).status
      : undefined;
    const diagnosticCategory = cause && typeof cause === "object" && "diagnosticCategory" in cause
      ? (cause as { diagnosticCategory?: unknown }).diagnosticCategory
      : undefined;
    const failureCategory = typeof diagnosticCategory === "string"
      ? diagnosticCategory
      : providerStatus === 429 ? "provider_quota_or_rate_limited"
        : typeof providerStatus === "number" ? "provider_http_error" : "unknown";
    return respond({
      provider: "groq",
      model: GROQ_MODEL_ID,
      status: failureCategory,
      failure_category: failureCategory,
      provider_http_status: typeof providerStatus === "number" ? providerStatus : null,
      checked_at: new Date().toISOString(),
    }, 502);
  }
}
