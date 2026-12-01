import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const callback = read("../apps/web/app/api/auth/github/callback/route.ts");
const channel = read("../agent/channels/eve.ts");
const ownerAuth = read("../apps/web/lib/owner-github.ts");
const logout = read("../apps/web/app/api/auth/github/logout/route.ts");
const chat = read("../apps/web/app/_components/agent-chat.tsx");
const ownerPage = read("../apps/web/app/owner/page.tsx");

test("chat and owner APIs share one long-lived HttpOnly owner cookie", () => {
  assert.match(ownerAuth, /OWNER_SESSION_COOKIE = "eve_owner_session"/);
  assert.match(callback, /response\.cookies\.set\(OWNER_SESSION_COOKIE, accessToken/);
  assert.match(callback, /appendExpiredCookie\(response, "eve_owner_github", "\/api\/owner"\)/);
  assert.doesNotMatch(callback, /cookies\.set\("eve_owner_github"/);
  assert.match(callback, /path: "\/"/);
  assert.match(callback, /maxAge: 30 \* 24 \* 60 \* 60/);
  assert.match(callback, /httpOnly: true/);
  assert.match(callback, /sameSite: "lax"/);
  assert.match(channel, /OWNER_COOKIE = "eve_owner_session"/);
  assert.doesNotMatch(callback, /cookies\.set\(EVE_AGENT_OWNER_COOKIE/);
});

test("owner sign-out clears the unified and legacy sessions", () => {
  assert.match(logout, /path: "\/", maxAge: 0/);
  assert.match(logout, /appendExpiredCookie\(response, "eve_owner_github", "\/api\/owner"\)/);
  assert.match(logout, /path: "\/", maxAge: 0/);
  assert.match(logout, /"eve_agent_owner"/);
});

test("owner controls live inside the primary chat workspace", () => {
  assert.match(chat, /import OwnerConsole from "@\/app\/owner\/owner-console"/);
  assert.match(chat, /Owner workspace/);
  assert.match(chat, /Back to Eve chat/);
  assert.match(ownerPage, /redirect\("\/"\)/);
});
