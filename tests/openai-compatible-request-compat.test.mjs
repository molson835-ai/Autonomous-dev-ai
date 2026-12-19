import test from "node:test";
import assert from "node:assert/strict";
import { stripUnsupportedAssistantReasoningContent } from "../agent/lib/openai-compatible-request-compat.mjs";

test("removes reasoning_content from assistant history only", () => {
  const body = JSON.stringify({
    model: "@cf/zai-org/glm-4.7-flash",
    messages: [
      { role: "user", content: "question", reasoning_content: "user metadata" },
      { role: "assistant", content: "checking", reasoning_content: "internal reasoning" },
      { role: "tool", content: "tool result" },
    ],
  });

  const result = JSON.parse(stripUnsupportedAssistantReasoningContent(body));
  assert.equal(result.messages[0].reasoning_content, "user metadata");
  assert.equal(Object.hasOwn(result.messages[1], "reasoning_content"), false);
  assert.equal(result.messages[1].content, "checking");
  assert.deepEqual(result.messages[2], { role: "tool", content: "tool result" });
});

test("preserves tool calls, signatures, and unrelated assistant metadata", () => {
  const signature = "provider-tool-signature";
  const body = JSON.stringify({
    messages: [{
      role: "assistant",
      content: null,
      reasoning_content: "remove only this field",
      tool_calls: [{
        id: "call_1",
        type: "function",
        function: { name: "repository_readonly", arguments: "{}" },
        extra_content: { google: { thought_signature: signature } },
      }],
      metadata: { trace: "keep-me" },
    }],
  });

  const result = JSON.parse(stripUnsupportedAssistantReasoningContent(body));
  assert.equal(Object.hasOwn(result.messages[0], "reasoning_content"), false);
  assert.equal(result.messages[0].tool_calls[0].function.name, "repository_readonly");
  assert.equal(result.messages[0].tool_calls[0].extra_content.google.thought_signature, signature);
  assert.deepEqual(result.messages[0].metadata, { trace: "keep-me" });
});

test("returns the original request unchanged when no assistant reasoning field exists", () => {
  const body = JSON.stringify({ messages: [{ role: "assistant", content: "hello" }] });
  assert.equal(stripUnsupportedAssistantReasoningContent(body), body);
});

test("returns malformed, non-message, and non-string inputs unchanged", () => {
  assert.equal(stripUnsupportedAssistantReasoningContent("{"), "{");
  const body = JSON.stringify({ prompt: "hello" });
  assert.equal(stripUnsupportedAssistantReasoningContent(body), body);
  assert.equal(stripUnsupportedAssistantReasoningContent(undefined), undefined);
});
