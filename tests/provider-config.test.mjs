import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const agent = readFileSync(new URL("../agent/agent.ts", import.meta.url), "utf8");
const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

test("Cloudflare Workers AI remains the primary provider; Gemini is separately gated", () => {
  assert.match(agent, /cloudflare\.chatModel\("@cf\/zai-org\/glm-4\.7-flash"\)/);
  assert.match(agent, /env\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(agent, /env\.CLOUDFLARE_API_TOKEN/);
  assert.match(agent, /"missing-account-id"/);
  assert.match(agent, /"missing-api-token"/);
  assert.match(agent, /env\.GEMINI_API_KEY/);
  assert.match(agent, /env\.GEMINI_FREE_TIER_ENABLED/);
  assert.match(agent, /env\.GEMINI_BILLING_ACCOUNT_ATTACHED/);
  assert.match(agent, /createCloudflareNeuronGuard\(geminiFallbackModel, groqFallbackModel\)/);
  assert.doesNotMatch(agent, /createOpenAI\(|createAnthropic\(|gateway\.ai/i);
  assert.equal(packageJson.dependencies["@ai-sdk/openai-compatible"], "^3.0.87");
});

test("Gemini fallback is explicitly opt-in and requires a no-billing attestation", () => {
  const policy = readFileSync(new URL("../agent/lib/gemini-fallback-policy.mjs", import.meta.url), "utf8");
  assert.match(agent, /"missing-account-id"/);
  assert.match(agent, /"missing-api-token"/);
  assert.match(policy, /enabled === "true"/);
  assert.match(policy, /billingAccountAttached === "false"/);
  assert.match(policy, /typeof apiKey === "string"/);
  assert.match(policy, /apiKey\.trim\(\)\.length > 0/);
});

test("provider context matches GLM-4.7-Flash while session usage remains independently bounded", () => {
  assert.match(agent, /modelContextWindowTokens: 131_072/);
  assert.match(agent, /const MAX_SESSION_INPUT_TOKENS = 400_000/);
  assert.match(agent, /const MAX_SESSION_OUTPUT_TOKENS = 4_000/);
  assert.match(agent, /window\.inputTokens - window\.cacheReadTokens >= MAX_SESSION_INPUT_TOKENS/);
  assert.match(agent, /window\.outputTokens >= MAX_SESSION_OUTPUT_TOKENS/);
  assert.match(agent, /createCloudflareNeuronGuard/);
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
  // Production Agent Run telemetry recorded 71,883 uncached input tokens in its first turn.
  // Eve checks sessionUsage before the next model call, so a lower cap strands the turn
  // before it can finish the task's tool sequence and call task_transition.
  assert.ok(limit > 71_883, "session limit must exceed the observed 71,883-token startup turn");
  assert.ok(limit >= 400_000, "budget must allow several full-context tool turns before stopping");
  assert.ok(limit < 131_072 * 4, "budget must remain bounded relative to the model context");
});

test("Groq is optional, fixed-model and separately gated by explicit free-tier settings", () => {
  assert.match(agent, /env\.GROQ_API_KEY/);
  assert.match(agent, /env\.GROQ_FREE_TIER_ENABLED/);
  assert.match(agent, /env\.GROQ_BILLING_ACCOUNT_ATTACHED/);
  assert.match(agent, /createCloudflareNeuronGuard\(geminiFallbackModel, groqFallbackModel\)/);
  const policy = readFileSync(new URL("../agent/lib/gemini-fallback-policy.mjs", import.meta.url), "utf8");
  assert.match(policy, /GROQ_FREE_TIER_MODEL = "openai\/gpt-oss-120b"/);
  assert.match(policy, /export function isGroqFreeTierFallbackEnabled/);
});
