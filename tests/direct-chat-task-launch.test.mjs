import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

const [instructions, taskTool, worker, chat, authStart, authCallback, manualPrompt] = await Promise.all([
  read("../agent/instructions.md"),
  read("../agent/tools/task_propose.ts"),
  read("../memory/worker/src/index.ts"),
  read("../apps/web/app/_components/agent-chat.tsx"),
  read("../apps/web/app/api/auth/github/route.ts"),
  read("../apps/web/app/api/auth/github/callback/route.ts"),
  read("../agent/prompts/owner-approved-manual-run.ts"),
]);

test("verified owner can start approved-goal work directly from Eve chat", () => {
  for (const required of [
    "Direct owner-chat task launch",
    "Stay in Eve chat",
    "Discover `task_list` with `eve__search`",
    "Discover `task_list` with `eve__search`, invoke via `eve__tool`",
    "eve__tool",
    "`eve-digital-product-pipeline`",
    "`products/digital-products/`",
    "`ebay-inventory-audit-development`",
    "`products/ebay-inventory-audit/`",
    "Never use the eBay goal for digital-product work",
    "`owner_approved=false`",
    "`mission_authorized=false`",
    "Let the Durable Object wake-up own claiming and execution",
    "Report that the task was queued, not that work has started",
    "Product-first revenue mission",
    "create_csv_artifact",
  ]) assert.ok(instructions.includes(required), `missing direct-chat rule: ${required}`);
  assert.match(instructions, /owner alone publishes/i,
    "the owner must retain the publish decision");
  assert.match(instructions, /owner alone handles publication and commerce/i,
    "publication and commerce must remain owner-operated");
  assert.match(instructions, /sells, negotiates, handles payments, provides support/i,
    "Eve's customer-facing and commercial boundary must remain explicit");
  assert.match(taskTool, /verified owner requests work inside the exact active goal/);
  assert.match(taskTool, /schedules its Durable Object wake-up/);
  assert.match(taskTool, /research, planning, development, testing, documentation, and maintenance/);
  assert.match(taskTool, /A request targeting either approved project path must include its matching goal_id/);
  assert.match(taskTool, /omitting the goal ID for an approved project path is rejected/);
  assert.match(taskTool, /owner alone handles every customer-facing and commercial action/);
  assert.match(taskTool, /approved_scope exactly products\/digital-products\//);
  assert.doesNotMatch(taskTool, /authorized truthful prospect contact|outreach preparation|sales preparation|fulfillment planning/);
  assert.match(taskTool, /Standalone artifact tools persist HTML and CSV/);
  assert.match(taskTool, /independently verified XLSX workbooks/);
  assert.match(taskTool, /SVG poster-collection ZIPs/);
  assert.match(taskTool, /canUseTaskLifecycleTools\(ctx\)/);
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

test("manual task execution resumes from step journal and uses persistent memory", () => {
  assert.match(manualPrompt, /read_task_steps/);
  assert.match(manualPrompt, /memory_recall/);
  assert.match(manualPrompt, /record_task_step/);
  assert.match(manualPrompt, /stable step_key and UUID idempotency_key/);
  assert.match(manualPrompt, /if the journal is unavailable or conflicts, pause/);
  assert.match(manualPrompt, /If the journal write still fails or the tool is unavailable, pause/);
  assert.match(instructions, /record it once with `record_task_step`/);
  assert.match(instructions, /Recall relevant approved memories with `memory_recall`/);
});
