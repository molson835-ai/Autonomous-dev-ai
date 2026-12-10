import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const routes = [
  "apps/web/app/page.tsx",
  "apps/web/app/s/page.tsx",
  "apps/web/app/s/[sessionId]/page.tsx",
];

test("every Eve chat route is wrapped by the client-side React diagnostic boundary", () => {
  for (const path of routes) {
    const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    assert.match(source, /AgentChatErrorBoundary/);
    assert.match(source, /<AgentChatErrorBoundary>/);
    assert.match(source, /<\/AgentChatErrorBoundary>/);
  }
});

test("the diagnostic boundary exposes React's component stack without sending it to a server", () => {
  const source = readFileSync(
    new URL("../apps/web/app/_components/agent-chat-error-boundary.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /componentDidCatch/);
  assert.match(source, /info\.componentStack/);
  assert.match(source, /aria-label="React error diagnostic"/);
  assert.match(source, /navigator\.clipboard/);
  assert.doesNotMatch(source, /fetch\s*\(/);
});
