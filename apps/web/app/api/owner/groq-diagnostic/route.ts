import { NextResponse } from "next/server";
import { getVerifiedOwnerLogin, isSameOriginRequest } from "@/lib/owner-github";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const GROQ_MODEL_ID = "openai/gpt-oss-120b";
const REQUEST_TIMEOUT_MS = 5_000;
const MIN_PROBE_INTERVAL_MS = 10_000;

// Best-effort per-isolate cooldown; this is not a globally coordinated rate limiter.
let lastProbeAt = 0;

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export async function GET(request: Request) {
  // This is a read-only GET. Reject an explicit mismatched Origin, but allow
  // normal top-level navigations from another app/browser context (which may
  // carry Sec-Fetch-Site: cross-site and no Origin header).
  if (request.headers.has("origin") && !isSameOriginRequest(request)) {
    return respond({ provider: "groq", status: "origin_not_allowed" }, 403);
  }

  const ownerLogin = await getVerifiedOwnerLogin();
  if (!ownerLogin) {
    return respond({ provider: "groq", status: "owner_authentication_required" }, 401);
  }

  if (process.env.VERCEL_ENV !== "production") {
    return respond({ provider: "groq", status: "production_only" }, 409);
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey?.trim()) {
    return respond({ provider: "groq", model: GROQ_MODEL_ID, status: "api_key_missing" }, 503);
  }
  if (process.env.GROQ_FREE_TIER_ENABLED !== "true") {
    return respond({ provider: "groq", model: GROQ_MODEL_ID, status: "provider_disabled" }, 409);
  }
  if (process.env.GROQ_BILLING_ACCOUNT_ATTACHED !== "false") {
    return respond({ provider: "groq", model: GROQ_MODEL_ID, status: "free_tier_safety_guard_blocked" }, 409);
  }

  const now = Date.now();
  if (now - lastProbeAt < MIN_PROBE_INTERVAL_MS) {
    return respond({ provider: "groq", model: GROQ_MODEL_ID, status: "diagnostic_rate_limited" }, 429);
  }
  lastProbeAt = now;

  try {
    // GET /models validates the server-side key and whether Groq lists the
    // fixed configured model. It does not submit a prompt or consume inference tokens.
    const upstream = await fetch(GROQ_MODELS_URL, {
      method: "GET",
      headers: {
        authorization: "Bearer " + apiKey,
        accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!upstream.ok) {
      return respond({
        provider: "groq",
        model: GROQ_MODEL_ID,
        status: "provider_http_error",
        provider_http_status: upstream.status,
        model_listed: null,
        checked_at: new Date().toISOString(),
      });
    }

    const payload: unknown = await upstream.json().catch(() => null);
    const models = payload && typeof payload === "object" && "data" in payload && Array.isArray(payload.data)
      ? payload.data
      : [];
    const modelListed = models.some((entry: unknown) =>
      !!entry && typeof entry === "object" && "id" in entry && entry.id === GROQ_MODEL_ID
    );

    return respond({
      provider: "groq",
      model: GROQ_MODEL_ID,
      status: modelListed ? "available" : "model_not_listed",
      provider_http_status: upstream.status,
      model_listed: modelListed,
      checked_at: new Date().toISOString(),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return respond({
      provider: "groq",
      model: GROQ_MODEL_ID,
      status: timedOut ? "provider_timeout" : "provider_network_error",
      provider_http_status: null,
      model_listed: null,
      checked_at: new Date().toISOString(),
    });
  }
}
