import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTO_COMPACT_MIN_HISTORY_CHARS,
  AUTO_COMPACT_MIN_MESSAGES,
  estimateHistoryChars,
  shouldAutoCompact,
} from "../agent/lib/context-compaction-policy.mjs";

test("history size includes serialized message parts without exposing their content", () => {
  assert.equal(estimateHistoryChars([{ parts: [{ type: "text", text: "hello" }] }]),
    JSON.stringify([{ type: "text", text: "hello" }]).length);
});

test("automatic compaction waits for both message-count and history-size thresholds", () => {
  assert.equal(shouldAutoCompact({
    messageCount: AUTO_COMPACT_MIN_MESSAGES - 1,
    historyChars: AUTO_COMPACT_MIN_HISTORY_CHARS + 1,
  }), false);
  assert.equal(shouldAutoCompact({
    messageCount: AUTO_COMPACT_MIN_MESSAGES,
    historyChars: AUTO_COMPACT_MIN_HISTORY_CHARS - 1,
  }), false);
  assert.equal(shouldAutoCompact({
    messageCount: AUTO_COMPACT_MIN_MESSAGES,
    historyChars: AUTO_COMPACT_MIN_HISTORY_CHARS,
  }), true);
});

test("automatic compaction does not repeat until additional messages arrive", () => {
  assert.equal(shouldAutoCompact({
    messageCount: 12,
    historyChars: AUTO_COMPACT_MIN_HISTORY_CHARS,
    lastCompactionMessageCount: 9,
  }), false);
  assert.equal(shouldAutoCompact({
    messageCount: 13,
    historyChars: AUTO_COMPACT_MIN_HISTORY_CHARS,
    lastCompactionMessageCount: 9,
  }), true);
});

test("unmeasurable history fails closed instead of returning a partial size", () => {
  const circular = {};
  circular.self = circular;
  assert.equal(Number.isNaN(estimateHistoryChars([{ parts: [circular] }])), true);
  assert.equal(Number.isNaN(estimateHistoryChars(null)), true);
  assert.equal(shouldAutoCompact({
    messageCount: AUTO_COMPACT_MIN_MESSAGES + 4,
    historyChars: estimateHistoryChars([{ parts: [circular] }]),
  }), false);
});
