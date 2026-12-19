import assert from "node:assert/strict";
import test from "node:test";
import { reserveOrRunWithGeminiFallback, estimateRequestTokens, GROQ_SAFE_REQUEST_TOKEN_BUDGET, summarizeGeminiPromptSignatures } from "../agent/lib/gemini-fallback-runner.mjs";
import { ALL_SPECIAL_TOKENS, countTokens } from "gpt-tokenizer/model/gpt-oss-120b";

const localBudgetError = () => Object.assign(new Error("local budget reached"), {
  name: "EVEQuotaReservationError",
  reason_code: "local_neuron_budget_reached",
});

test("generate uses Gemini once only after the exact local safety-target reservation error", async () => {
  let primaryReservations = 0;
  let geminiCalls = 0;
  let fallbackLogs = 0;
  const result = { text: "fallback result", usage: {} };
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => {
      primaryReservations++;
      throw localBudgetError();
    },
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; return result; },
      doStream: async () => { throw new Error("unexpected stream call"); },
    },
    params: {},
    mode: "generate",
    onFallback: () => { fallbackLogs++; },
  });

  assert.equal(primaryReservations, 1);
  assert.equal(geminiCalls, 1);
  assert.equal(fallbackLogs, 1);
  assert.deepEqual(decision, { kind: "fallback", provider: "gemini", result });
});

test("stream uses Gemini once only after the exact local safety-target reservation error", async () => {
  let geminiCalls = 0;
  const result = { stream: new ReadableStream() };
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: {
      doGenerate: async () => { throw new Error("unexpected generate call"); },
      doStream: async () => { geminiCalls++; return result; },
    },
    params: {},
    mode: "stream",
  });

  assert.equal(geminiCalls, 1);
  assert.deepEqual(decision, { kind: "fallback", provider: "gemini", result });
});

test("fallback provider timing reports numeric setup duration without request content", async () => {
  const originalNow = Date.now;
  const originalInfo = console.info;
  const events = [];
  let clock = 100;
  Date.now = () => clock;
  console.info = (...args) => events.push(args);
  const result = { stream: new ReadableStream() };
  try {
    const decision = await reserveOrRunWithGeminiFallback({
      reserve: async () => { throw localBudgetError(); },
      fallbackModel: {
        doGenerate: async () => { throw new Error("unexpected generate call"); },
        doStream: async () => { clock += 37; return result; },
      },
      params: {
        prompt: [{ role: "user", content: "private prompt content" }],
        tools: [{ name: "private_tool", description: "private schema content" }],
      },
      mode: "stream",
    });
    assert.equal(decision.result, result);
  } finally {
    Date.now = originalNow;
    console.info = originalInfo;
  }
  assert.equal(events.length, 1);
  assert.equal(events[0][0], "EVE_MODEL_PROVIDER_TIMING");
  assert.deepEqual(events[0][1], {
    provider: "gemini",
    operation: "stream",
    phase: "stream_setup",
    duration_ms: 37,
    outcome: "returned",
  });
  const serialized = JSON.stringify(events);
  assert.equal(serialized.includes("private prompt content"), false);
  assert.equal(serialized.includes("private schema content"), false);
  assert.equal(serialized.includes("private_tool"), false);
});

test("fallback provider timing records failures without logging provider error content", async () => {
  const originalWarn = console.warn;
  const events = [];
  console.warn = (...args) => events.push(args);
  const providerError = new Error("private provider response");
  try {
    await assert.rejects(reserveOrRunWithGeminiFallback({
      reserve: async () => { throw localBudgetError(); },
      fallbackModel: {
        doGenerate: async () => { throw providerError; },
        doStream: async () => { throw new Error("unexpected stream call"); },
      },
      params: {},
      mode: "generate",
    }), error => error.name === "EVEGeminiFallbackError");
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(events.length, 1);
  assert.equal(events[0][0], "EVE_MODEL_PROVIDER_TIMING");
  assert.equal(Number.isFinite(events[0][1].duration_ms), true);
  assert.ok(events[0][1].duration_ms >= 0);
  assert.deepEqual(events[0][1], {
    provider: "gemini",
    operation: "generate",
    phase: "generate_complete",
    duration_ms: events[0][1].duration_ms,
    outcome: "failed",
  });
  assert.equal(JSON.stringify(events).includes("private provider response"), false);
});

test("successful Cloudflare reservation always remains primary", async () => {
  let geminiCalls = 0;
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => "reservation-123",
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; return {}; },
      doStream: async () => { geminiCalls++; return {}; },
    },
    params: {},
    mode: "generate",
  });

  assert.deepEqual(decision, { kind: "primary", reservationId: "reservation-123" });
  assert.equal(geminiCalls, 0);
});

test("provider quota, telemetry, unknown, and non-reservation errors never invoke Gemini", async () => {
  const errors = [
    Object.assign(new Error("provider quota"), { name: "EVEQuotaReservationError", reason_code: "quota_circuit_open" }),
    Object.assign(new Error("telemetry unavailable"), { name: "EVEQuotaReservationError", reason_code: "quota_telemetry_unavailable" }),
    Object.assign(new Error("unknown"), { name: "EVEQuotaReservationError", reason_code: "unclassified" }),
    Object.assign(new Error("wrong category"), { name: "EVEQuotaGuardError", reason_code: "local_neuron_budget_reached" }),
    new Error("ordinary reservation failure"),
  ];

  for (const error of errors) {
    let geminiCalls = 0;
    await assert.rejects(
      reserveOrRunWithGeminiFallback({
        reserve: async () => { throw error; },
        fallbackModel: {
          doGenerate: async () => { geminiCalls++; return {}; },
          doStream: async () => { geminiCalls++; return {}; },
        },
        params: {},
        mode: "generate",
      }),
      thrown => thrown === error,
    );
    assert.equal(geminiCalls, 0);
  }
});

test("Gemini failure is wrapped as a non-retryable plain error and is not retried", async () => {
  const providerError = Object.assign(new Error("429 rate limit"), { status: 429 });
  let geminiCalls = 0;

  await assert.rejects(
    reserveOrRunWithGeminiFallback({
      reserve: async () => { throw localBudgetError(); },
      fallbackModel: {
        doGenerate: async () => { geminiCalls++; throw providerError; },
        doStream: async () => { geminiCalls++; throw providerError; },
      },
      params: {},
      mode: "generate",
    }),
    error => error.name === "EVEGeminiFallbackError"
      && error.constructor === Error
      && error.cause === providerError,
  );

  assert.equal(geminiCalls, 1);
});

test("missing Gemini model leaves local safety-target errors fail-closed", async () => {
  const error = localBudgetError();
  await assert.rejects(
    reserveOrRunWithGeminiFallback({
      reserve: async () => { throw error; },
      params: {},
      mode: "generate",
    }),
    thrown => thrown === error,
  );
});

test("Groq is called once after Gemini quota failure and never loops", async () => {
  let geminiCalls = 0, groqCalls = 0;
  const decision = await reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: {
      doGenerate: async () => { geminiCalls++; throw Object.assign(new Error("429 rate limit"), { status: 429 }); },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    secondaryFallbackModel: {
      doGenerate: async () => { groqCalls++; return { text: "groq" }; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    params: {}, mode: "generate",
  });
  assert.equal(decision.provider, "groq");
  assert.equal(geminiCalls, 1);
  assert.equal(groqCalls, 1);
});

test("permanent Gemini authorization failures do not fall through to Groq", async () => {
  let groqCalls = 0;
  await assert.rejects(reserveOrRunWithGeminiFallback({
    reserve: async () => { throw localBudgetError(); },
    fallbackModel: {
      doGenerate: async () => { throw Object.assign(new Error("unauthorized"), { status: 401 }); },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    secondaryFallbackModel: {
      doGenerate: async () => { groqCalls++; return {}; },
      doStream: async () => { throw new Error("unexpected stream"); },
    },
    params: {}, mode: "generate",
  }), /free model fallbacks are unavailable/);
  assert.equal(groqCalls, 0);
});


test("Groq preflight blocks oversized requests and reports numeric-only context breakdown", async () => {
  let groqCalls = 0;
  const oversizedParams = {
    prompt: [
      { role: "system", content: "private-system-" + "s".repeat(100) },
      { role: "user", content: "private-user-" + "The quick brown fox jumps over the lazy dog. ".repeat(1_000) },
    ],
    tools: [{ name: "private-tool-name", description: "private-tool-description", inputSchema: { type: "object" } }],
  };
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    await assert.rejects(reserveOrRunWithGeminiFallback({
      reserve: async () => { throw localBudgetError(); },
      fallbackModel: {
        doGenerate: async () => { throw Object.assign(new Error("429 rate limit"), { status: 429 }); },
        doStream: async () => { throw new Error("unexpected stream"); },
      },
      secondaryFallbackModel: {
        doGenerate: async () => { groqCalls++; return {}; },
        doStream: async () => { groqCalls++; return {}; },
      },
      params: oversizedParams,
      mode: "generate",
    }), error => error.name === "EVEProviderFallbackError"
      && /above the safe 6000-token request budget/.test(error.message)
      && /system_chars=/.test(error.message)
      && /tool_schema_chars=/.test(error.message)
      && /No Groq request was sent/.test(error.message));
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(groqCalls, 0);
  const preflightWarnings = warnings.filter(([event]) => event === "EVE_GROQ_PREFLIGHT_BLOCKED");
  assert.equal(preflightWarnings.length, 1);
  const diagnostic = JSON.stringify(preflightWarnings[0][1]);
  assert.match(diagnostic, /system_content_chars/);
  assert.match(diagnostic, /tool_schema_chars/);
  assert.equal(diagnostic.includes("private-system"), false);
  assert.equal(diagnostic.includes("private-user"), false);
  assert.equal(diagnostic.includes("private-tool-description"), false);
});

test("tool-call turns expose numeric-only diagnostics when Groq preflight blocks", async () => {
  let groqCalls = 0;
  const params = {
    prompt: [
      { role: "system", content: "private-system-" + "s".repeat(100) },
      { role: "user", content: "private-user-" + "The quick brown fox jumps over the lazy dog. ".repeat(1_000) },
      {
        role: "assistant",
        content: [{
          type: "tool-call",
          toolName: "private-tool-name",
          toolCallId: "private-tool-call-id",
          input: { privateArgument: "private-tool-argument" },
        }],
      },
      { role: "tool", content: [{ type: "tool-result", output: "private-tool-result" }] },
    ],
    tools: [{ name: "private-tool-schema-name", description: "private-tool-description", inputSchema: { type: "object" } }],
  };
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    await assert.rejects(reserveOrRunWithGeminiFallback({
      reserve: async () => { throw localBudgetError(); },
      secondaryFallbackModel: {
        doGenerate: async () => { groqCalls++; return {}; },
        doStream: async () => { groqCalls++; return {}; },
      },
      params,
      mode: "generate",
    }), error => error.name === "EVEProviderFallbackError"
      && /above the safe 6000-token request budget/.test(error.message)
      && /assistant_tool_calls=1/.test(error.message)
      && /signed_assistant_tool_calls=0/.test(error.message)
      && /No Groq request was sent/.test(error.message));
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(groqCalls, 0);
  const preflightWarnings = warnings.filter(([event]) => event === "EVE_GROQ_PREFLIGHT_BLOCKED");
  assert.equal(preflightWarnings.length, 1);
  const diagnostic = JSON.stringify(preflightWarnings[0][1]);
  for (const field of [
    "estimated_request_tokens", "safe_request_token_budget", "serialized_request_chars",
    "system_content_chars", "conversation_content_chars", "tool_schema_chars",
    "assistantToolCalls", "signedAssistantToolCalls",
  ]) assert.ok(diagnostic.includes(field), "missing numeric diagnostic: " + field);
  for (const secret of [
    "private-system", "private-user", "private-tool-name", "private-tool-call-id",
    "private-tool-argument", "private-tool-result", "private-tool-description",
  ]) assert.equal(diagnostic.includes(secret), false, "diagnostic leaked " + secret);
});

test("request-size estimate uses the gpt-oss Harmony tokenizer and adds framing headroom", () => {
  const params = {
    prompt: [
      { role: "system", content: "System instructions with Unicode: café 漢字 🧭" },
      { role: "user", content: "Check this request." },
    ],
    tools: [{
      name: "read_repository",
      description: "Read a repository file",
      inputSchema: {
        type: "object",
        required: ["path"],
        properties: { path: { type: "string", description: "Repository-relative path" } },
      },
    }],
  };
  const serialized = JSON.stringify(params);
  const tokenizerCount = countTokens(serialized, { allowedSpecial: ALL_SPECIAL_TOKENS });
  const expected = Math.ceil(tokenizerCount * 1.2) + 16 + (2 * 4) + 12;

  assert.equal(estimateRequestTokens(params), expected);
  assert.ok(estimateRequestTokens({ prompt: [{ content: "The quick brown fox jumps over the lazy dog. ".repeat(30) }] }) > 100);
  assert.equal(estimateRequestTokens({ prompt: [] }) <= GROQ_SAFE_REQUEST_TOKEN_BUDGET, true);
});

test("request-size estimate includes large tool schemas and fails closed for unserializable input", () => {
  const small = estimateRequestTokens({ prompt: [{ role: "user", content: "hello" }], tools: [] });
  const large = estimateRequestTokens({
    prompt: [{ role: "user", content: "hello" }],
    tools: [{ name: "large_tool", description: "schema ".repeat(2_000), inputSchema: { type: "object" } }],
  });
  assert.ok(large > small);

  const circular = {};
  circular.self = circular;
  assert.equal(estimateRequestTokens(circular), null);
});

test("Gemini prompt signature diagnostics count metadata without exposing signature values", () => {
  const signature = "never-log-this-signature";
  const profile = summarizeGeminiPromptSignatures({
    prompt: [
      { role: "user", content: "question" },
      {
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolName: "eve__search",
            providerOptions: { googleGeminiFreeTier: { thoughtSignature: signature } },
          },
          { type: "tool-call", toolName: "repository_readonly" },
        ],
      },
      { role: "tool", content: [{ type: "tool-result", toolName: "eve__search", output: "ok" }] },
    ],
  });

  assert.deepEqual(profile, { assistantToolCalls: 2, signedAssistantToolCalls: 1 });
  assert.equal(JSON.stringify(profile).includes(signature), false);
});

test("Gemini prompt signature diagnostics safely handle missing and malformed prompt data", () => {
  assert.deepEqual(summarizeGeminiPromptSignatures({ prompt: [] }), {
    assistantToolCalls: 0,
    signedAssistantToolCalls: 0,
  });
  assert.deepEqual(summarizeGeminiPromptSignatures({ prompt: [{ role: "assistant", content: "text" }] }), {
    assistantToolCalls: 0,
    signedAssistantToolCalls: 0,
  });
  assert.deepEqual(summarizeGeminiPromptSignatures(null), {
    assistantToolCalls: 0,
    signedAssistantToolCalls: 0,
  });
});
