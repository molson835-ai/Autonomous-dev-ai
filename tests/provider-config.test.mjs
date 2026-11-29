import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const agent = readFileSync(new URL("../agent/agent.ts", import.meta.url), "utf8");
const policy = readFileSync(new URL("../agent/lib/gemini-fallback-policy.mjs", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
test("Cloudflare remains primary; Gemini and Groq are optional separately gated free fallbacks", () => {
  assert.match(agent, /cloudflare\.chatModel\("@cf\/zai-org\/glm-4\.7-flash"\)/);
  assert.match(agent, /createCloudflareNeuronGuard\(geminiFallbackModel, groqFallbackModel\)/);
  assert.match(agent, /env\.GEMINI_API_KEY/);
  assert.match(agent, /env\.GROQ_API_KEY/);
  assert.match(agent, /env\.GROQ_FREE_TIER_ENABLED/);
  assert.match(agent, /env\.GROQ_BILLING_ACCOUNT_ATTACHED/);
  assert.equal(packageJson.dependencies["@ai-sdk/openai-compatible"], "^3.0.87");
});
test("Groq cannot be enabled without an explicit no-billing attestation", () => {
  assert.match(policy, /export function isGroqFreeTierFallbackEnabled/);
  assert.match(policy, /billingAccountAttached === "false"/);
});
