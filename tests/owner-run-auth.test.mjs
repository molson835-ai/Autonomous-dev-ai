import test from "node:test";
import assert from "node:assert/strict";
import { buildOwnerChannelCookieHeader } from "../apps/web/lib/owner-run-auth.mjs";

test("builds the Eve owner cookie header from a valid opaque token", () => {
  assert.equal(
    buildOwnerChannelCookieHeader("eve_owner_github", "gho_0123456789abcdef"),
    "eve_owner_github=gho_0123456789abcdef",
  );
});

test("rejects missing, oversized, or cookie-injection tokens", () => {
  assert.equal(buildOwnerChannelCookieHeader("eve_owner_github", ""), null);
  assert.equal(buildOwnerChannelCookieHeader("eve_owner_github", "x".repeat(4097)), null);
  assert.equal(buildOwnerChannelCookieHeader("eve_owner_github", "valid; Path=/"), null);
  assert.equal(buildOwnerChannelCookieHeader("eve_owner_github", "valid\r\nCookie: injected"), null);
  assert.equal(buildOwnerChannelCookieHeader("bad;name", "valid"), null);
});

test("does not manufacture an owner cookie for an absent session", () => {
  assert.equal(buildOwnerChannelCookieHeader("eve_owner_github", undefined), null);
});
