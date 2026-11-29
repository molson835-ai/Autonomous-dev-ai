import assert from "node:assert/strict";
import test from "node:test";
import {
  GEMINI_FREE_TIER_MODEL, GROQ_FREE_TIER_MODEL,
  isGeminiFreeTierFallbackEnabled, isGroqFreeTierFallbackEnabled,
  isLocalNeuronBudgetFallback,
} from "../agent/lib/gemini-fallback-policy.mjs";

const good = { apiKey: "key", enabled: "true", billingAccountAttached: "false" };
test("fixed free-tier models are explicit", () => {
  assert.equal(GEMINI_FREE_TIER_MODEL, "gemini-3.8-flash");
  assert.equal(GROQ_FREE_TIER_MODEL, "openai/gpt-oss-120b");
});
test("both providers require key, explicit enablement and no-billing attestation", () => {
  for (const fn of [isGeminiFreeTierFallbackEnabled, isGroqFreeTierFallbackEnabled]) {
    assert.equal(fn(good), true);
    assert.equal(fn({ ...good, billingAccountAttached: "true" }), false);
    assert.equal(fn({ ...good, enabled: "false" }), false);
    assert.equal(fn({ ...good, apiKey: "" }), false);
    assert.equal(fn({ apiKey: "key", enabled: "true" }), false);
  }
});
test("only exact local neuron safety target opens fallback chain", () => {
  assert.equal(isLocalNeuronBudgetFallback({ name: "EVEQuotaReservationError", reason_code: "local_neuron_budget_reached" }), true);
  assert.equal(isLocalNeuronBudgetFallback({ name: "EVEQuotaReservationError", reason_code: "quota_circuit_open" }), false);
});
