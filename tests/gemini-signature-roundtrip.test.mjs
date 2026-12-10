import test from "node:test";
import assert from "node:assert/strict";
import { generateText, stepCountIs, tool } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";

test("custom Gemini provider names round-trip thought signatures through tool history", async () => {
  const signature = "mock-gemini-thought-signature";
  const requests = [];

  const mockFetch = async (_input, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    const hasToolResult = body.messages.some((message) => message.role === "tool");

    const response = hasToolResult
      ? {
          id: "chatcmpl-2",
          object: "chat.completion",
          created: 1,
          model: body.model,
          choices: [{
            index: 0,
            message: { role: "assistant", content: "done" },
            finish_reason: "stop",
          }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }
      : {
          id: "chatcmpl-1",
          object: "chat.completion",
          created: 1,
          model: body.model,
          choices: [{
            index: 0,
            message: {
              role: "assistant",
              content: null,
              tool_calls: [{
                id: "call_1",
                type: "function",
                function: { name: "get_weather", arguments: '{"city":"Tokyo"}' },
                extra_content: { google: { thought_signature: signature } },
              }],
            },
            finish_reason: "tool_calls",
          }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        };

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const provider = createOpenAICompatible({
    name: "google-gemini-free-tier",
    baseURL: "https://gemini-mock.invalid/v1",
    apiKey: "mock-only",
    fetch: mockFetch,
  });

  await generateText({
    model: provider.chatModel("gemini-3.8-flash"),
    tools: {
      get_weather: tool({
        description: "Get current weather for a city",
        inputSchema: z.object({ city: z.string() }),
        execute: async ({ city }) => ({ city, temp_c: 21 }),
      }),
    },
    stopWhen: stepCountIs(3),
    prompt: "Call get_weather for Tokyo.",
  });

  assert.equal(requests.length, 2, "expected one model request before and one after the tool");
  const replayedCall = requests[1].messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => message.tool_calls ?? [])
    .find((call) => call.id === "call_1");

  assert.ok(replayedCall, "second request should replay the original assistant tool call");
  assert.equal(
    replayedCall.extra_content?.google?.thought_signature,
    signature,
    "second request must preserve the original Gemini thought signature",
  );
});
