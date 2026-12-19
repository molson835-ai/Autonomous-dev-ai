/**
 * The Cloudflare Workers AI OpenAI-compatible Chat Completions endpoint
 * rejects reasoning_content on assistant messages in request history.
 *
 * Keep the assistant's visible content, tool calls, tool-call metadata, and
 * every other message field intact. This only removes the unsupported
 * provider-specific reasoning field before the request is sent.
 */
export function stripUnsupportedAssistantReasoningContent(body) {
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
