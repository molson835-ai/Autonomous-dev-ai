import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../apps/web/app/api/owner/groq-fallback-diagnostic/route.ts", import.meta.url), "utf8");

test("live Groq fallback diagnostic is owner-only, production-only and free-tier gated before inference", () => {
  const origin = route.indexOf('request.headers.has("origin") && !isSameOriginRequest(request)');
  const owner = route.indexOf("await getVerifiedOwnerLogin()");
  const production = route.indexOf('process.env.VERCEL_ENV !== "production"');
  const key = route.indexOf("const apiKey = process.env.GROQ_API_KEY");
  const call = route.indexOf("await fetch(GROQ_CHAT_URL");
  assert.ok(origin >= 0 && owner > origin && production > owner && key > production && call > key);
  assert.match(route, /GROQ_FREE_TIER_ENABLED !== "true"/);
  assert.match(route, /GROQ_BILLING_ACCOUNT_ATTACHED !== "false"/);
  assert.match(route, /MIN_PROBE_INTERVAL_MS = 60_000/);
});

test("diagnostic exercises the shared fallback runner with a synthetic Gemini 429 and one fixed minimal Groq prompt", () => {
  assert.match(route, /reserveOrRunWithGeminiFallback/);
  assert.match(route, /reason_code: "local_neuron_budget_reached"/);
  assert.match(route, /status: 429/);
  assert.match(route, /syntheticGeminiQuotaError/);
  assert.match(route, /Reply with the single word OK\./);
  assert.match(route, /max_completion_tokens: 256/);
  assert.match(route, /reasoning_effort: "low"/);
  assert.match(route, /include_reasoning: false/);
  assert.match(route, /fallback_path: "synthetic_local_budget_to_gemini_429_to_groq"/);
  assert.match(route, /status: "inference_succeeded"/);
  assert.doesNotMatch(route, /request\.json\(|request\.text\(/);
  assert.doesNotMatch(route, /console\.(log|info|error).*apiKey/);
});

test("diagnostic returns sanitized results and never exposes generated text or provider bodies", () => {
  for (const status of [
    "origin_not_allowed", "owner_authentication_required", "production_only",
    "api_key_missing", "provider_disabled", "free_tier_safety_guard_blocked",
    "diagnostic_rate_limited", "fallback_path_not_selected", "inference_succeeded",
    "provider_quota_or_rate_limited", "provider_http_error", "timeout",
    "network_failure", "invalid_provider_response", "unknown",
  ]) assert.ok(route.includes(status), status);
  assert.match(route, /diagnosticCategory: timedOut \? "timeout" : "network_failure"/);
  assert.match(route, /diagnosticCategory: upstream\.status === 429 \? "provider_quota_or_rate_limited" : "provider_http_error"/);
  assert.match(route, /diagnosticCategory: "invalid_provider_response"/);
  assert.match(route, /failure_category: failureCategory/);
  assert.doesNotMatch(route, /content:\s*content/);
  assert.doesNotMatch(route, /upstream\.text\(/);
  assert.match(route, /cache-control.*no-store/);
});
