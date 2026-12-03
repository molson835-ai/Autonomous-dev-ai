import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

const [instructions, taskTool, worker, chat, authStart, authCallback] = await Promise.all([
  read("../agent/instructions.md"),
  read("../agent/tools/task_propose.ts"),
  read("../memory/worker/src/index.ts"),
  read("../apps/web/app/_components/agent-chat.tsx"),
  read("../apps/web/app/api/auth/github/route.ts"),
  read("../apps/web/app/api/auth/github/callback/route.ts"),
]);

test("verified owner can start approved-goal work directly from Eve chat", () => {
  for (const required of [
    "Direct owner-chat task launch",
    "Do not send the owner to the Owner Console",
    "First call `task_list`",
    "call `task_propose`",
    "`goal_id: ebay-inventory-audit-development`",
    "`owner_approved=false`",
    "`mission_authorized=false`",
    "let the Durable Object wake-up own claiming and execution",
    "Report that the task was queued, not that work has started",
    "Product-first revenue mission",
    "create_csv_artifact",
  ]) assert.ok(instructions.includes(required), `missing direct-chat rule: ${required}`);
  assert.match(instructions, /owner reviews and decides whether to publish/i,
    "the owner must retain the publish decision");
  assert.match(instructions, /owner handles all publication/i,
    "publication must remain owner-operated");
  assert.match(instructions, /Eve does not sell, contact prospects or customers, publish offers/i,
    "Eve must not perform customer-facing or publishing actions");
  assert.match(taskTool, /verified owner requests work inside the exact active goal/);
  assert.match(taskTool, /schedules its Durable Object wake-up/);
  assert.match(taskTool, /research, planning, development, testing, documentation, maintenance, market validation, pricing, and marketing preparation/);
  assert.match(taskTool, /current Worker allowlist and runtime tools do not enable those actions/);
  assert.match(taskTool, /prepare drafts only until audited capabilities are implemented and verified/);
  assert.doesNotMatch(taskTool, /authorized truthful prospect contact|outreach preparation|sales preparation|fulfillment planning/);
  assert.match(taskTool, /standalone HTML and CSV only/);
  assert.match(taskTool, /canUseWriteTools\(ctx\)/);
});

test("Worker queues only exact server-approved goal tasks and schedules durable wake-up", () => {
  assert.match(worker, /getApprovedGoal\(goalId\)/);
  assert.match(worker, /isApprovedGoalTaskInput\(taskInput\)/);
  assert.match(worker, /createTaskRecord\(\{ id: crypto\.randomUUID\(\), \.\.\.taskInput \}, \{ now, missionAuthorized: false \}\)/);
  assert.match(worker, /await this\.scheduleTaskWakeup\(\)/);
});

test("Eve chat includes owner controls in the same workspace", () => {
  assert.match(chat, /import OwnerConsole from "@\/app\/owner\/owner-console"/);
  assert.match(chat, /Owner workspace/);
  assert.match(chat, /Back to Eve chat/);
  assert.match(chat, /onOwnerWorkspace/);
  assert.match(chat, /Talk directly with Eve/);
  assert.doesNotMatch(chat, /href="\/owner"/);
});

test("GitHub OAuth always returns to the single Eve workspace", () => {
  assert.doesNotMatch(authStart, /return_to|OWNER_OAUTH_RETURN_COOKIE/);
  assert.doesNotMatch(authCallback, /return_to|OWNER_OAUTH_RETURN_COOKIE|new URL\(returnTo/);
  assert.match(authCallback, /new URL\("\/", request\.url\)/);
  assert.match(authCallback, /isConfiguredOwnerId\(user\.id\)/);
  assert.match(authCallback, /OWNER_SESSION_COOKIE/);
});
