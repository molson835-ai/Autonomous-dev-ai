import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gemini = readFileSync(new URL("../docs/gemini-free-tier-fallback.md", import.meta.url), "utf8");
const groq = readFileSync(new URL("../docs/groq-free-tier-fallback.md", import.meta.url), "utf8");
const runner = readFileSync(new URL("../agent/lib/gemini-fallback-runner.mjs", import.meta.url), "utf8");

test("Gemini documentation accurately describes the optional single Groq fallback", () => {
  assert.match(gemini, /Gemini itself is called at most once/);
  assert.match(gemini, /recognized quota, rate-limit, or transient failure/);
  assert.match(gemini, /separately gated Groq free-tier fallback once/);
  assert.match(gemini, /Permanent Gemini failures/);
  assert.match(gemini, /docs\/groq-free-tier-fallback\.md/);
  assert.doesNotMatch(gemini, /No automatic retry, model escalation, or secondary fallback is performed/);
});

test("Gemini and Groq remain separate, independently gated providers", () => {
  assert.match(groq, /optional third provider/);
  assert.match(groq, /GROQ_FREE_TIER_ENABLED=true/);
  assert.match(groq, /GROQ_BILLING_ACCOUNT_ATTACHED=false/);
  assert.match(runner, /if \(!fallbackModel \|\| !isLocalNeuronBudgetFallback\(error\)\) throw error/);
  assert.match(runner, /if \(!secondaryFallbackModel\) throw createGeminiFallbackError/);
  assert.match(runner, /failure === "permanent"/);
});
