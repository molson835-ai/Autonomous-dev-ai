import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../apps/web/app/api/owner/groq-diagnostic/route.ts", import.meta.url), "utf8");

test("Groq connectivity diagnostic authenticates owner and enforces request, production and free-tier gates before network access", () => {
  const originGate = route.indexOf('request.headers.has("origin") && !isSameOriginRequest(request)');
  const auth = route.indexOf("await getVerifiedOwnerLogin()");
  const productionGate = route.indexOf('process.env.VERCEL_ENV !== "production"');
  const keyGate = route.indexOf("const apiKey = process.env.GROQ_API_KEY");
  const providerCall = route.indexOf("await fetch(GROQ_MODELS_URL");
  assert.ok(originGate >= 0 && auth > originGate && productionGate > auth && keyGate > productionGate && providerCall > keyGate);
  assert.match(route, /isSameOriginRequest/);
  assert.doesNotMatch(route, /sec-fetch-site/);
  assert.match(route, /read-only GET/);
  assert.match(route, /GROQ_FREE_TIER_ENABLED !== "true"/);
  assert.match(route, /GROQ_BILLING_ACCOUNT_ATTACHED !== "false"/);
});

test("Groq diagnostic uses one read-only model-list request and never returns credentials or upstream bodies", () => {
  assert.match(route, /https:\/\/api\.groq\.com\/openai\/v1\/models/);
  assert.match(route, /method: "GET"/);
  assert.match(route, /AbortSignal\.timeout\(REQUEST_TIMEOUT_MS\)/);
  assert.match(route, /openai\/gpt-oss-120b/);
  assert.match(route, /provider_http_status: upstream\.status/);
  assert.match(route, /model_listed: modelListed/);
  assert.match(route, /authorization:\s*"Bearer "\s*\+\s*apiKey/);
  assert.doesNotMatch(route, /upstream\.text\(/);
  assert.doesNotMatch(route, /respond\(\{[^}]*\bapiKey\b/s);
  assert.match(route, /cache-control.*no-store/);
});

test("Groq diagnostic exposes sanitized outcomes and a best-effort cooldown", () => {
  for (const status of [
    "origin_not_allowed",
    "owner_authentication_required",
    "production_only",
    "api_key_missing",
    "provider_disabled",
    "free_tier_safety_guard_blocked",
    "diagnostic_rate_limited",
    "provider_http_error",
    "provider_timeout",
    "provider_network_error",
    "available",
    "model_not_listed",
  ]) assert.ok(route.includes(status), status);
  assert.match(route, /MIN_PROBE_INTERVAL_MS = 10_000/);
  assert.match(route, /checked_at: new Date\(\)\.toISOString\(\)/);
});
