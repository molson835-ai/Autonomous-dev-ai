import test from "node:test";
import assert from "node:assert/strict";
import { stripGeminiUnsupportedReasoningContent, summarizeGeminiRequestSignatures } from "../agent/lib/gemini-request-compat.mjs";

test("removes unsupported reasoning_content from assistant history only", () => {
  const body = JSON.stringify({
    model: "gemini-3.8-flash",
    messages: [
      { role: "user", content: "question", reasoning_content: "user metadata" },
      { role: "assistant", content: "checking", reasoning_content: "private reasoning" },
      { role: "tool", content: "tool result" },
    ],
  });

  const result = JSON.parse(stripGeminiUnsupportedReasoningContent(body));
  assert.equal(result.messages[0].reasoning_content, "user metadata");
  assert.equal(Object.hasOwn(result.messages[1], "reasoning_content"), false);
  assert.equal(result.messages[1].content, "checking");
  assert.deepEqual(result.messages[2], { role: "tool", content: "tool result" });
});

test("preserves Gemini thought signatures and all unrelated assistant fields", () => {
  const signature = "mock-gemini-thought-signature";
  const body = JSON.stringify({
    messages: [{
      role: "assistant",
      content: null,
      reasoning_content: "remove this field",
      tool_calls: [{
        id: "call_1",
        type: "function",
        function: { name: "eve__search", arguments: "{}" },
        extra_content: { google: { thought_signature: signature } },
      }],
      metadata: { trace: "keep-me" },
    }],
  });

  const result = JSON.parse(stripGeminiUnsupportedReasoningContent(body));
  assert.equal(Object.hasOwn(result.messages[0], "reasoning_content"), false);
  assert.equal(
    result.messages[0].tool_calls[0].extra_content.google.thought_signature,
    signature,
  );
  assert.deepEqual(result.messages[0].metadata, { trace: "keep-me" });
});

test("returns the original body unchanged when no assistant reasoning field exists", () => {
  const body = JSON.stringify({ messages: [{ role: "assistant", content: "hello" }] });
  assert.equal(stripGeminiUnsupportedReasoningContent(body), body);
});

test("returns malformed or non-message request bodies unchanged", () => {
  assert.equal(stripGeminiUnsupportedReasoningContent("{"), "{");
  const body = JSON.stringify({ prompt: "hello" });
  assert.equal(stripGeminiUnsupportedReasoningContent(body), body);
  assert.equal(stripGeminiUnsupportedReasoningContent(undefined), undefined);
});


test("summarizes signed assistant tool calls without exposing signature values", () => {
  const profile = summarizeGeminiRequestSignatures(JSON.stringify({ messages: [
    { role: "assistant", tool_calls: [
      { id: "call_1", extra_content: { google: { thought_signature: "secret-signature" } } },
      { id: "call_2", extra_content: { google: { thought_signature: "" } } },
    ] },
    { role: "user", tool_calls: [{ id: "ignored", extra_content: { google: { thought_signature: "ignored" } } }] },
  ] }));
  assert.deepEqual(profile, { assistantToolCalls: 2, signedAssistantToolCalls: 1 });
  assert.equal(JSON.stringify(profile).includes("secret-signature"), false);
});
