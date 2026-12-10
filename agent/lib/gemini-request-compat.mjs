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
