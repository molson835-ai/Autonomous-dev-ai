export const AUTO_COMPACT_MIN_MESSAGES = 8;
export const AUTO_COMPACT_MIN_HISTORY_CHARS = 12_000;
export const AUTO_COMPACT_RETRY_MESSAGE_INTERVAL = 4;

export function estimateHistoryChars(messages) {
  if (!Array.isArray(messages)) return Number.NaN;
  let total = 0;
  for (const message of messages) {
    try {
      const serialized = JSON.stringify(message?.parts ?? []);
      if (typeof serialized !== "string") return Number.NaN;
      total += serialized.length;
      if (!Number.isSafeInteger(total)) return Number.NaN;
    } catch {
      // An incomplete measurement must never be interpreted as a small history.
      return Number.NaN;
    }
  }
  return total;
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
