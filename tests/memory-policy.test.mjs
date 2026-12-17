import test from "node:test";
import assert from "node:assert/strict";
import { isSafeMemoryText, normalizeMemoryQuery, tokenizeMemoryQuery } from "../agent/lib/memory-policy.mjs";

test("accepts ordinary task experience and learning notes", () => {
  assert.equal(isSafeMemoryText("Fixed the route handler and verified the integration test."), true);
});

test("rejects empty, oversized, and credential-like content", () => {
  assert.equal(isSafeMemoryText("   "), false);
  assert.equal(isSafeMemoryText("x".repeat(6001)), false);
  assert.equal(isSafeMemoryText("API_KEY=abc1234567890"), false);
  assert.equal(isSafeMemoryText("Bearer abcdefghijklmnopqrstuvwxyz123456"), false);
  assert.equal(isSafeMemoryText("-----BEGIN PRIVATE KEY-----\\nsecret"), false);
});

test("normalizes recall queries without changing non-string input", () => {
  assert.equal(normalizeMemoryQuery("  calculator learning  "), "calculator learning");
  assert.equal(normalizeMemoryQuery(123), "");
  assert.equal(normalizeMemoryQuery("x".repeat(400)).length, 300);
});

test("tokenizes multi-word recall queries independent of order and removes duplicates", () => {
  assert.deepEqual(tokenizeMemoryQuery("  Rocket, BLUE rocket bedroom  "), ["rocket", "blue", "bedroom"]);
  assert.deepEqual(tokenizeMemoryQuery("!!!"), []);
  assert.deepEqual(tokenizeMemoryQuery("one two three four five six seven eight nine"), [
    "one", "two", "three", "four", "five", "six", "seven", "eight",
  ]);
});
