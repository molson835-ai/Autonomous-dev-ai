import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../apps/web/app/api/internal/task-wakeup/route.ts", import.meta.url), "utf8");
const claimTool = readFileSync(new URL("../agent/tools/task_claim_next.ts", import.meta.url), "utf8");

test("internal wake-up route authenticates, rechecks eligibility, and starts only the idempotent Eve session", () => {
  const productionGuard = route.indexOf('process.env.VERCEL_ENV !== "production"');
  const sharedSecretCheck = route.indexOf("constantTimeEqual(suppliedToken, configuredToken)");
  const statusRecheck = route.indexOf('new URL("/v1/internal/wakeup-status", MEMORY_API)');
  const oidc = route.indexOf("await getVercelOidcToken()");
  const sessionStart = route.indexOf('new URL("/eve/v1/session", request.url)');
  assert.ok(productionGuard >= 0);
  assert.ok(sharedSecretCheck > productionGuard);
  assert.ok(statusRecheck > sharedSecretCheck);
  assert.ok(oidc > statusRecheck);
  assert.ok(sessionStart > oidc);

  assert.match(route, /authorization:\s*"Bearer " \+ configuredToken/);
  assert.match(route, /authorization:\s*"Bearer " \+ oidcToken/);
  assert.match(route, /operationId:\s*value\.operation_id/);
  assert.match(route, /typeof payload\.sessionId !== "string"/);
  assert.match(route, /Task claim and completion remain unconfirmed/);
  assert.match(route, /claim_selector/);
  assert.match(route, /SCHEDULED_TASK_CLAIM_SELECTOR/);
  assert.match(route, /No Eve session was started/);
  assert.match(route, /Pass every selector field exactly as provided/);
  assert.doesNotMatch(route, /\/v1\/tasks\/[^\n]*\/transition/);

  // The deferred resolver must turn the authenticated wake-up marker into a
  // literal schema bound to one exact task and, for protected goals, its tuple.
  assert.match(claimTool, /function scheduledSelectorFromInput\(input: unknown\)/);
  assert.match(claimTool, /SCHEDULED_TASK_CLAIM_SELECTOR/);
  assert.match(claimTool, /task_id:\s*z\.literal\(selector\.task_id\)/);
  assert.match(claimTool, /goal_id:\s*z\.literal\(selector\.goal_id\)/);
  assert.match(claimTool, /scope_id:\s*z\.literal\(selector\.scope_id!/);
  assert.match(claimTool, /project_path:\s*z\.literal\(selector\.project_path!/);
  assert.match(claimTool, /if \(scheduledSelector\) return createScheduledTaskTool\(scheduledSelector\)/);
});

test("the wake-up operation identifier is validated against task ID and due timestamp", () => {
  assert.match(route, /value\.operation_id !== `eve-task-\$\{value\.task_id\}-\$\{Date\.parse\(value\.next_run_at\)\}`/);
});
