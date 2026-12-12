import test from "node:test";
import assert from "node:assert/strict";
import { streamText, stepCountIs, tool } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
import { preserveGeminiLateThoughtSignatures } from "../agent/lib/gemini-request-compat.mjs";

test("streaming Gemini tool calls retain a thought signature arriving after the function name", async () => {
  const signature = "mock-late-gemini-thought-signature";
  const requests = [];
  const telemetry = [];

  const encode = (value) => new TextEncoder().encode(`data: ${JSON.stringify(value)}

`);
  const streamResponse = (chunks) => new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encode(chunk));
        controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );

  const mockFetch = async (_input, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    const hasToolResult = body.messages.some((message) => message.role === "tool");

    if (hasToolResult) {
      return streamResponse([
        {
          id: "chatcmpl-stream-2",
          object: "chat.completion.chunk",
          created: 1,
          model: body.model,
          choices: [{ index: 0, delta: { role: "assistant", content: "done" }, finish_reason: null }],
        },
        {
          id: "chatcmpl-stream-2",
          object: "chat.completion.chunk",
          created: 1,
          model: body.model,
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
        },
      ]);
    }

    return streamResponse([
      {
        id: "chatcmpl-stream-1",
        object: "chat.completion.chunk",
        created: 1,
        model: body.model,
        choices: [{
          index: 0,
          delta: {
            role: "assistant",
            tool_calls: [{
              index: 0,
              id: "call_late_signature",
              type: "function",
              function: { name: "get_weather", arguments: "" },
            }],
          },
          finish_reason: null,
        }],
      },
      {
        id: "chatcmpl-stream-1",
        object: "chat.completion.chunk",
        created: 1,
        model: body.model,
        choices: [{
          index: 0,
          delta: {
            tool_calls: [{
              index: 0,
              function: { arguments: '{"city":"Tokyo"}' },
              extra_content: { google: { thought_signature: signature } },
            }],
          },
          finish_reason: null,
        }],
      },
      {
        id: "chatcmpl-stream-1",
        object: "chat.completion.chunk",
        created: 1,
        model: body.model,
        choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
      },
    ]);
  };

  const provider = createOpenAICompatible({
    name: "google-gemini-free-tier",
    baseURL: "https://gemini-mock.invalid/v1",
    apiKey: "mock-only",
    fetch: async (...args) => preserveGeminiLateThoughtSignatures(await mockFetch(...args), {
      onTelemetry: (event) => telemetry.push(event),
    }),
  });

  await streamText({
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
  }).consumeStream();

  assert.equal(requests.length, 2, "expected one streamed tool-call request and one follow-up request");
  assert.deepEqual(telemetry, [{
    toolCallDeltas: 2,
    signedToolCallDeltas: 1,
    promotedSignatures: 1,
  }], "telemetry must count signature presence without exposing its value");
  const replayedCall = requests[1].messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => message.tool_calls ?? [])
    .find((call) => call.id === "call_late_signature");

  assert.ok(replayedCall, "second request should replay the original assistant tool call");
  assert.equal(
    replayedCall.extra_content?.google?.thought_signature,
    signature,
    "second request must preserve a signature delivered after the function name",
  );
});
