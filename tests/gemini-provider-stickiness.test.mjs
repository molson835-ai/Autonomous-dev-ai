import assert from "node:assert/strict";
import test from "node:test";
import {
  reserveOrRunWithGeminiFallback,
  summarizeActiveTurnToolCalls,
} from "../agent/lib/gemini-fallback-runner.mjs";

const localBudgetError = () => Object.assign(new Error("local budget reached"), {
  name: "EVEQuotaReservationError",
  reason_code: "local_neuron_budget_reached",
});
const signedGeminiCall = (id = "gemini-call") => ({
  role: "assistant",
  content: [{
    type: "tool-call",
    toolCallId: id,
    toolName: "eve__search",
    input: { query: "safe" },
    providerOptions: { googleGeminiFreeTier: { thoughtSignature: "synthetic-signature" } },
  }],
});
const unsignedToolCall = (id = "unsigned-call") => ({
  role: "assistant",
  content: [{
    type: "tool-call",
    toolCallId: id,
    toolName: "eve__search",
    input: { query: "safe" },
  }],
});
const toolResult = (id = "gemini-call") => ({
  role: "tool",
  content: [{ type: "tool-result", toolCallId: id, output: { ok: true } }],
});

test("a Gemini tool call pins the active user turn to Gemini and never falls through to Groq", async () => {
  let reservations = 0;
  let geminiCalls = 0;
  let groqCalls = 0;
  const geminiError = Object.assign(new Error("temporary Gemini outage"), { status: 503 });
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { reservations++; throw localBudgetError(); },
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; throw geminiError; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    secondaryFallbackModel: {
      doGenerate: async () => { groqCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    params: { prompt: [
      { role: "user", content: "Find a file." },
      signedGeminiCall(),
      toolResult(),
    ] },
    mode: "generate",
  }).catch(error => error);

  assert.equal(reservations, 0, "a pinned Gemini turn must not return to Cloudflare first");
  assert.equal(geminiCalls, 1);
  assert.equal(groqCalls, 0, "a Gemini failure after its tool call must fail closed");
  assert.equal(decision.name, "EVEGeminiFallbackError");
  assert.equal(decision.cause, geminiError);
});

test("mixed signed Gemini and unsigned tool calls in one user turn fail closed before any provider", async () => {
  let reservations = 0, geminiCalls = 0, groqCalls = 0;
  await assert.rejects(reserveOrRunWithGeminiFallback({
    reserve: async () => { reservations++; return "reservation"; },
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    secondaryFallbackModel: {
      doGenerate: async () => { groqCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    params: { prompt: [
      { role: "user", content: "Continue." },
      signedGeminiCall(),
      toolResult(),
      unsignedToolCall("groq-call"),
      toolResult("groq-call"),
    ] },
    mode: "generate",
  }), /mixed-provider tool-call history/);
  assert.equal(reservations, 0);
  assert.equal(geminiCalls, 0);
  assert.equal(groqCalls, 0);
});

test("an unsigned Cloudflare tool-call turn falls directly to bounded Groq when local reservation is exhausted", async () => {
  let geminiCalls = 0, groqCalls = 0, fallbackLogs = 0;
  const params = { prompt: [
    { role: "user", content: "Continue." },
    unsignedToolCall("cloudflare-call"),
    toolResult("cloudflare-call"),
  ] };
  const groqResult = { text: "continued by groq" };
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    secondaryFallbackModel: {
      doGenerate: async received => {
        groqCalls++;
        assert.deepEqual(received, params);
        return groqResult;
      },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    onSecondaryFallback: details => {
      fallbackLogs++;
      assert.equal(details.from, "cloudflare");
      assert.equal(details.reason, "local_neuron_budget_reached");
      assert.ok(details.estimatedTokens <= 6_000);
    },
    params,
    mode: "generate",
  });
  assert.deepEqual(decision, { kind: "fallback", provider: "groq", result: groqResult });
  assert.equal(geminiCalls, 0, "unsigned tool history must never be sent to Gemini");
  assert.equal(groqCalls, 1);
  assert.equal(fallbackLogs, 1);
});

test("an unsigned tool-call turn remains on Cloudflare when its primary reservation succeeds", async () => {
  let cloudflareCalls = 0, geminiCalls = 0, groqCalls = 0;
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { cloudflareCalls++; return "cloudflare-reservation"; },
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    secondaryFallbackModel: {
      doGenerate: async () => { groqCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    params: { prompt: [
      { role: "user", content: "Continue the Cloudflare tool loop." },
      unsignedToolCall("cloudflare-call"),
      toolResult("cloudflare-call"),
    ] },
    mode: "generate",
  });
  assert.deepEqual(decision, { kind: "primary", reservationId: "cloudflare-reservation" });
  assert.equal(cloudflareCalls, 1);
  assert.equal(geminiCalls, 0);
  assert.equal(groqCalls, 0);
});

test("a new user message resets the active-turn affinity without retaining prior-turn tool calls", async () => {
  const profile = summarizeActiveTurnToolCalls({ prompt: [
    { role: "user", content: "Earlier task." },
    signedGeminiCall("old-call"),
    toolResult("old-call"),
    { role: "user", content: "A new task." },
  ] });
  assert.deepEqual(profile, { assistantToolCalls: 0, signedAssistantToolCalls: 0 });
});

test("provider affinity is derived per request and does not leak across concurrent sessions", async () => {
  let geminiCalls = 0, cloudflareReservations = 0;
  const [pinned, independent] = await Promise.all([
    reserveOrRunWithGeminiFallback({
      reserve: async () => { throw new Error("must not reserve for pinned Gemini"); },
      fallbackModel: {
        doGenerate: async () => { geminiCalls++; return { text: "gemini" }; },
        doStream: async () => { throw new Error("unexpected stream"); },
      },
      params: { prompt: [{ role: "user", content: "A" }, signedGeminiCall()] },
      mode: "generate",
    }),
    reserveOrRunWithGeminiFallback({
      reserve: async () => { cloudflareReservations++; return "other-session-reservation"; },
      fallbackModel: {
        doGenerate: async () => { throw new Error("must not call Gemini"); },
        doStream: async () => { throw new Error("unexpected stream"); },
      },
      params: { prompt: [{ role: "user", content: "B" }] },
      mode: "generate",
    }),
  ]);
  assert.equal(pinned.provider, "gemini");
  assert.equal(independent.kind, "primary");
  assert.equal(geminiCalls, 1);
  assert.equal(cloudflareReservations, 1);
});
