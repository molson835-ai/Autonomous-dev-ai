export const AUTO_COMPACT_MIN_MESSAGES = 8;
export const AUTO_COMPACT_MIN_HISTORY_CHARS = 12_000;
export const AUTO_COMPACT_RETRY_MESSAGE_INTERVAL = 4;

export function estimateHistoryChars(messages) {
  if (!Array.isArray(messages)) return 0;
  return messages.reduce((total, message) => {
    try {
      return total + JSON.stringify(message?.parts ?? []).length;
    } catch {
      // If a message cannot be measured safely, force the caller to use a
      // separate explicit compact action rather than guessing its size.
      return total;
    }
  }, 0);
}

export function shouldAutoCompact({
  messageCount,
  historyChars,
  lastCompactionMessageCount = 0,
}) {
  if (!Number.isInteger(messageCount) || messageCount < AUTO_COMPACT_MIN_MESSAGES) return false;
  if (!Number.isFinite(historyChars) || historyChars < AUTO_COMPACT_MIN_HISTORY_CHARS) return false;
  return messageCount - lastCompactionMessageCount >= AUTO_COMPACT_RETRY_MESSAGE_INTERVAL;
}
