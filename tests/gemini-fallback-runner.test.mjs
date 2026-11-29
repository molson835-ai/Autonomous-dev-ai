import assert from "node:assert/strict";
import test from "node:test";
import { reserveOrRunWithGeminiFallback } from "../agent/lib/gemini-fallback-runner.mjs";

const localBudgetError = () => Object.assign(new Error("local budget reached"), {
  name: "EVEQuotaReservationError", reason_code: "local_neuron_budget_reached",
});
const model = (fn) => ({ doGenerate: fn, doStream: fn });

test("Cloudflare primary remains first and no fallback runs after successful reservation", async () => {
  let calls = 0;
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => "reservation", fallbackModel: model(async () => { calls++; }),
    secondaryFallbackModel: model(async () => { calls++; }), params: {}, mode: "generate",
  });
  assert.equal(decision.kind, "primary");
  assert.equal(calls, 0);
});

test("Gemini runs only for the exact local neuron safety target", async () => {
  let gemini = 0, groq = 0;
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: model(async () => { gemini++; return { ok: true }; }),
    secondaryFallbackModel: model(async () => { groq++; return {}; }),
    params: {}, mode: "generate",
  });
  assert.equal(decision.provider, "gemini");
  assert.equal(gemini, 1);
  assert.equal(groq, 0);
});

test("Groq is called once after Gemini quota failure, with no retry loop", async () => {
  let gemini = 0, groq = 0;
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: model(async () => { gemini++; throw Object.assign(new Error("rate limit"), { status: 429 }); }),
    secondaryFallbackModel: model(async () => { groq++; return { ok: true }; }),
    params: {}, mode: "generate",
  });
  assert.equal(decision.provider, "groq");
  assert.equal(gemini, 1);
  assert.equal(groq, 1);
});

test("permanent Gemini auth errors do not fall through to Groq", async () => {
  let groq = 0;
  await assert.rejects(reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: model(async () => { throw Object.assign(new Error("unauthorized"), { status: 401 }); }),
    secondaryFallbackModel: model(async () => { groq++; return {}; }),
    params: {}, mode: "generate",
  }), /free model fallbacks are unavailable/);
  assert.equal(groq, 0);
});

test("Cloudflare hard quota and telemetry failures never invoke either fallback", async () => {
  for (const reason_code of ["quota_circuit_open", "quota_telemetry_unavailable", "unclassified"]) {
    let calls = 0;
    const error = Object.assign(new Error(reason_code), { name: "EVEQuotaReservationError", reason_code });
    await assert.rejects(reserveOrRunWithGeminiFallback({
      reserve: async () => { throw error; },
      fallbackModel: model(async () => { calls++; }),
      secondaryFallbackModel: model(async () => { calls++; }),
      params: {}, mode: "generate",
    }), thrown => thrown === error);
    assert.equal(calls, 0);
  }
});

test("Gemini and Groq failure pauses without a third provider or retries", async () => {
  let gemini = 0, groq = 0;
  await assert.rejects(reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: model(async () => { gemini++; throw Object.assign(new Error("429"), { status: 429 }); }),
    secondaryFallbackModel: model(async () => { groq++; throw Object.assign(new Error("429"), { status: 429 }); }),
    params: {}, mode: "generate",
  }), /free model fallbacks are unavailable/);
  assert.equal(gemini, 1);
  assert.equal(groq, 1);
});
