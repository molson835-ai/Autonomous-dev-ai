import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const agent = readFileSync(new URL("../agent/agent.ts", import.meta.url), "utf8");
const model = readFileSync(new URL("../agent/lib/eve-model.ts", import.meta.url), "utf8");
const provider = agent + "\n" + model;
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("Cloudflare Workers AI remains the primary provider; Gemini is separately gated", () => {
  assert.match(provider, /cloudflare\.chatModel\("@cf\/zai-org\/glm-4\.7-flash"\)/);
  assert.match(provider, /env\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(provider, /env\.CLOUDFLARE_API_TOKEN/);
  assert.match(provider, /"missing-account-id"/);
  assert.match(provider, /"missing-api-token"/);
  assert.match(provider, /env\.GEMINI_API_KEY/);
  assert.match(provider, /env\.GEMINI_FREE_TIER_ENABLED/);
  assert.match(provider, /env\.GEMINI_BILLING_ACCOUNT_ATTACHED/);
  assert.match(provider, /createCloudflareNeuronGuard\(geminiFallbackModel, groqFallbackModel\)/);
  assert.doesNotMatch(provider, /createOpenAI\(|createAnthropic\(|gateway\.ai/i);
  assert.equal(packageJson.dependencies["@ai-sdk/openai-compatible"], "^3.0.87");
});

test("Gemini fallback is explicitly opt-in and requires a no-billing attestation", () => {
  const policy = readFileSync(new URL("../agent/lib/gemini-fallback-policy.mjs", import.meta.url), "utf8");
  assert.match(provider, /"missing-account-id"/);
  assert.match(provider, /"missing-api-token"/);
  assert.match(policy, /enabled === "true"/);
  assert.match(policy, /billingAccountAttached === "false"/);
  assert.match(policy, /typeof apiKey === "string"/);
  assert.match(policy, /apiKey\.trim\(\)\.length > 0/);
});

test("provider context matches GLM-4.7-Flash while session usage remains independently bounded", () => {
  assert.match(model, /EVE_MODEL_CONTEXT_WINDOW_TOKENS = 131_072/);
  assert.match(agent, /modelContextWindowTokens: EVE_MODEL_CONTEXT_WINDOW_TOKENS/);
  assert.match(agent, /const MAX_SESSION_INPUT_TOKENS = 400_000/);
  assert.match(agent, /const MAX_SESSION_OUTPUT_TOKENS = 4_000/);
  assert.match(agent, /window\.inputTokens - window\.cacheReadTokens >= MAX_SESSION_INPUT_TOKENS/);
  assert.match(agent, /window\.outputTokens >= MAX_SESSION_OUTPUT_TOKENS/);
  assert.match(model, /createCloudflareNeuronGuard/);
});

test("provider quota exhaustion is converted to a non-retryable error for generate and stream", () => {
  const guard = readFileSync(new URL("../agent/lib/cloudflare-neuron-guard.ts", import.meta.url), "utf8");
  assert.match(guard, /export function nonRetryableQuotaError\(cause: unknown\): Error/);
  assert.match(guard, /error\.name = "EVEQuotaExhaustedError"/);
  assert.match(guard, /new Error\("EVE stopped this model request/);
  assert.equal((guard.match(/throw nonRetryableQuotaError\(error\)/g) ?? []).length, 2);
  assert.doesNotMatch(guard, /catch \(error\) \{ if \(isQuotaError\(error\)\) await circuit\(id\);/);
});

test("session input budget clears the observed first-turn prompt and permits task closeout", () => {
  const match = agent.match(/const MAX_SESSION_INPUT_TOKENS = ([0-9_]+)/);
  assert.ok(match, "session input limit must be explicit");
  const limit = Number(match[1].replaceAll("_", ""));
  assert.ok(limit > 71_883, "session limit must exceed the observed 71,883-token startup turn");
  assert.ok(limit >= 400_000, "budget must allow several full-context tool turns before stopping");
  assert.ok(limit < 131_072 * 4, "budget must remain bounded relative to the model context");
});

test("Groq is optional, fixed-model and separately gated by explicit free-tier settings", () => {
  assert.match(provider, /env\.GROQ_API_KEY/);
  assert.match(provider, /env\.GROQ_FREE_TIER_ENABLED/);
  assert.match(provider, /env\.GROQ_BILLING_ACCOUNT_ATTACHED/);
  assert.match(provider, /createCloudflareNeuronGuard\(geminiFallbackModel, groqFallbackModel\)/);
  const policy = readFileSync(new URL("../agent/lib/gemini-fallback-policy.mjs", import.meta.url), "utf8");
  assert.match(policy, /GROQ_FREE_TIER_MODEL = "openai\/gpt-oss-120b"/);
  assert.match(policy, /export function isGroqFreeTierFallbackEnabled/);
});
