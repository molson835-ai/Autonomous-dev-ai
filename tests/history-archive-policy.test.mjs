import test from "node:test";
import assert from "node:assert/strict";
import {
  isSafeArchiveText,
  normalizeArchiveMessage,
  normalizeArchiveQuery,
} from "../history-archive/worker/src/archive-policy.mjs";

test("archive accepts bounded ordinary conversation text", () => {
  assert.equal(isSafeArchiveText("Please help me compare these two spreadsheet approaches."), true);
});

test("archive rejects secrets and oversized message text", () => {
  assert.equal(isSafeArchiveText("api_key=abcdef0123456789"), false);
  assert.equal(isSafeArchiveText("x".repeat(6001)), false);
});

test("archive accepts only user and assistant text messages with strict fields", () => {
  assert.deepEqual(normalizeArchiveMessage({ id: "msg_123", role: "user", content: "Hello Eve" }), {
    id: "msg_123", role: "user", content: "Hello Eve",
  });
  assert.equal(normalizeArchiveMessage({ id: "tool_1", role: "tool", content: "result" }), null);
  assert.equal(normalizeArchiveMessage({ id: "msg_1", role: "user", content: "password=abcdefghijk" }), null);
  assert.equal(normalizeArchiveMessage({ id: "msg_1", role: "user", content: "hello", file: "private.pdf" }), null);
});

test("archive query normalization strips operators and caps input", () => {
  assert.equal(normalizeArchiveQuery("Eve history; DROP TABLE messages!"), "eve history  drop table messages");
  assert.equal(normalizeArchiveQuery("a".repeat(250)).length, 200);
});
