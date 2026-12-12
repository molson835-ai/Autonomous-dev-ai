/**
 * Gemini's OpenAI-compatible endpoint rejects assistant messages containing
 * reasoning_content. Keep this provider-specific so other providers retain it.
 *
 * Tool-call extra_content (including Google thought signatures) is deliberately
 * left untouched.
 */
export function stripGeminiUnsupportedReasoningContent(body) {
  if (typeof body !== "string") return body;

  let request;
  try {
    request = JSON.parse(body);
  } catch {
    return body;
  }

  if (!request || typeof request !== "object" || !Array.isArray(request.messages)) {
    return body;
  }

  let changed = false;
  const messages = request.messages.map((message) => {
    if (
      !message ||
      typeof message !== "object" ||
      Array.isArray(message) ||
      message.role !== "assistant" ||
      !Object.hasOwn(message, "reasoning_content")
    ) {
      return message;
    }

    const { reasoning_content: _unsupported, ...compatibleMessage } = message;
    changed = true;
    return compatibleMessage;
  });

  return changed ? JSON.stringify({ ...request, messages }) : body;
}


/**
 * Counts signed assistant tool calls in the outgoing Gemini-compatible request.
 * Returns numeric-only evidence; never returns or records signature values.
 */
export function summarizeGeminiRequestSignatures(body) {
  let request;
  try {
    request = typeof body === "string" ? JSON.parse(body) : body;
  } catch {
    return { assistantToolCalls: 0, signedAssistantToolCalls: 0 };
  }
  const calls = (Array.isArray(request?.messages) ? request.messages : []).flatMap((message) =>
    message?.role === "assistant" && Array.isArray(message.tool_calls) ? message.tool_calls : [],
  );
  const signedCalls = calls.filter((call) => {
    const signature = call?.extra_content?.google?.thought_signature;
    return typeof signature === "string" && signature.length > 0;
  });
  return { assistantToolCalls: calls.length, signedAssistantToolCalls: signedCalls.length };
}


function parseGeminiSseFrame(frame) {
  const lines = frame.split(/\r?\n/);
  const dataLines = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""));
  if (dataLines.length === 0) return null;

  const data = dataLines.join("\n");
  if (data === "[DONE]") return { done: true, lines };
  try {
    return { value: JSON.parse(data), lines };
  } catch {
    return null;
  }
}

function serializeGeminiSseFrame(lines, value) {
  const output = [];
  let inserted = false;
  for (const line of lines) {
    if (line.startsWith("data:")) {
      if (!inserted) {
        output.push("data: " + JSON.stringify(value));
        inserted = true;
      }
    } else {
      output.push(line);
    }
  }
  return inserted ? output.join("\n") : lines.join("\n");
}

/**
 * The OpenAI-compatible SDK captures tool-call metadata when it first sees a
 * call's function name. Gemini can send thought_signature in a later SSE delta,
 * after that call has already been emitted. Buffer only the tool-call portion
 * of a Gemini SSE response, then move each late signature onto that call's
 * first delta before the SDK parses it. Text-only responses remain streaming.
 */
export function preserveGeminiLateThoughtSignatures(response, { onTelemetry } = {}) {
  if (
    !response?.body ||
    !response.headers?.get("content-type")?.toLowerCase().includes("text/event-stream")
  ) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let textBuffer = "";
  let bufferedToolFrames = [];
  let finished = false;
  const output = [];

  const flushToolFrames = () => {
    if (bufferedToolFrames.length === 0) return;

    const parsedFrames = bufferedToolFrames.map((frame) => parseGeminiSseFrame(frame.raw));
    const firstFrameByCall = new Map();
    const signatureByCall = new Map();
    const promotedCallKeys = new Set();
    let toolCallDeltas = 0;
    let signedToolCallDeltas = 0;

    for (let frameIndex = 0; frameIndex < parsedFrames.length; frameIndex += 1) {
      const parsed = parsedFrames[frameIndex];
      const choices = parsed?.value?.choices;
      if (!Array.isArray(choices)) continue;

      for (const choice of choices) {
        const calls = choice?.delta?.tool_calls;
        if (!Array.isArray(calls)) continue;
        for (const call of calls) {
          toolCallDeltas += 1;
          const key = call?.index ?? call?.id;
          if (key === undefined || key === null) continue;
          if (!firstFrameByCall.has(key)) firstFrameByCall.set(key, frameIndex);
          const signature = call?.extra_content?.google?.thought_signature;
          if (typeof signature === "string" && signature.length > 0) {
            signedToolCallDeltas += 1;
            signatureByCall.set(key, signature);
            if (firstFrameByCall.get(key) < frameIndex) promotedCallKeys.add(key);
          }
        }
      }
    }

    for (let frameIndex = 0; frameIndex < bufferedToolFrames.length; frameIndex += 1) {
      const frame = bufferedToolFrames[frameIndex];
      const parsed = parsedFrames[frameIndex];
      if (!parsed?.value || !Array.isArray(parsed.value.choices)) {
        output.push(frame.raw + frame.delimiter);
        continue;
      }

      let changed = false;
      const choices = parsed.value.choices.map((choice) => {
        if (!Array.isArray(choice?.delta?.tool_calls)) return choice;
        const toolCalls = choice.delta.tool_calls.map((call) => {
          const key = call?.index ?? call?.id;
          if (key === undefined || key === null) return call;
          const signature = signatureByCall.get(key);
          if (!signature) return call;

          const extraContent = call.extra_content && typeof call.extra_content === "object"
            ? { ...call.extra_content }
            : {};
          const google = extraContent.google && typeof extraContent.google === "object"
            ? { ...extraContent.google }
            : {};
          if (firstFrameByCall.get(key) === frameIndex) {
            google.thought_signature = signature;
            extraContent.google = google;
            changed = true;
            return { ...call, extra_content: extraContent };
          }

          if (Object.hasOwn(google, "thought_signature")) {
            delete google.thought_signature;
            if (Object.keys(google).length > 0) extraContent.google = google;
            else delete extraContent.google;
            changed = true;
            return {
              ...call,
              ...(Object.keys(extraContent).length > 0 ? { extra_content: extraContent } : { extra_content: undefined }),
            };
          }
          return call;
        });
        return { ...choice, delta: { ...choice.delta, tool_calls: toolCalls } };
      });

      const value = changed ? { ...parsed.value, choices } : parsed.value;
      output.push((changed ? serializeGeminiSseFrame(parsed.lines, value) : frame.raw) + frame.delimiter);
    }

    try {
      onTelemetry?.({
        toolCallDeltas,
        signedToolCallDeltas,
        promotedSignatures: promotedCallKeys.size,
      });
    } catch {
      // Diagnostics must never change provider response handling.
    }
    bufferedToolFrames = [];
  };

  const processFrame = (raw, delimiter) => {
    const parsed = parseGeminiSseFrame(raw);
    if (parsed?.done) {
      flushToolFrames();
      output.push(raw + delimiter);
      return;
    }

    const hasToolCall = Array.isArray(parsed?.value?.choices) &&
      parsed.value.choices.some((choice) => Array.isArray(choice?.delta?.tool_calls) && choice.delta.tool_calls.length > 0);
    if (bufferedToolFrames.length > 0 || hasToolCall) {
      bufferedToolFrames.push({ raw, delimiter });
      const hasFinishReason = Array.isArray(parsed?.value?.choices) &&
        parsed.value.choices.some((choice) => choice?.finish_reason !== null && choice?.finish_reason !== undefined);
      if (hasFinishReason) flushToolFrames();
      return;
    }

    output.push(raw + delimiter);
  };

  const stream = new ReadableStream({
    async pull(controller) {
      try {
        while (output.length === 0 && !finished) {
          const { value, done } = await reader.read();
          if (done) {
            textBuffer += decoder.decode();
            if (textBuffer.length > 0) {
              processFrame(textBuffer, "");
              textBuffer = "";
            }
            flushToolFrames();
            finished = true;
            break;
          }

          textBuffer += decoder.decode(value, { stream: true });
          let match;
          while ((match = /\r?\n\r?\n/.exec(textBuffer)) !== null) {
            const raw = textBuffer.slice(0, match.index);
            const delimiter = match[0];
            textBuffer = textBuffer.slice(match.index + delimiter.length);
            processFrame(raw, delimiter);
          }
        }

        if (output.length > 0) {
          controller.enqueue(new TextEncoder().encode(output.shift()));
        } else if (finished) {
          controller.close();
        }
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason);
    },
  });

  return new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
