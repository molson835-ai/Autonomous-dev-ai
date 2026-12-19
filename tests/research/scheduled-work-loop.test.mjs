import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schedule = await readFile(new URL("../../agent/schedules/owner-approved-work-loop.ts", import.meta.url), "utf8");
const prompt = await readFile(new URL("../../agent/prompts/owner-approved-work-loop.ts", import.meta.url), "utf8");
const manualPrompt = await readFile(new URL("../../agent/prompts/owner-approved-manual-run.ts", import.meta.url), "utf8");
const workLoop = `${schedule}\\n${prompt}`;

test("scheduled work loop respects the Vercel Hobby daily cron limit", () => {
  assert.ok(schedule.includes('cron: "0 14 * * *"'));
});

test("scheduled work bootstraps one digital-product task only when the queue is idle", () => {
  for (const token of [
    "task_queue_status", "task_propose", "eve__search", "eve__tool", "queue_paused", "quota_blocked", "pending_tasks",
    "running_tasks", "quota_circuit_open", "local_neuron_budget_reached", "only_if_idle=true", "eve-auto-digital-product-YYYY-MM-DD", "current UTC date",
    "eve-digital-product-pipeline", "products/digital-products/", "task_type=development",
    "one concrete project", "owner-ready draft listing copy", "Durable Object wake-up",
    "Never enumerate task history", "Never call authored application tools directly by name",
  ]) assert.ok(workLoop.includes(token), `missing stable work-loop contract token: ${token}`);
  assert.doesNotMatch(prompt, /task_claim_next/);
});


test("idle-only proposals cannot duplicate queued work or bypass queue pause", async () => {
  const queueTool = await readFile(new URL("../../agent/tools/task_queue_status.ts", import.meta.url), "utf8");
  const proposalTool = await readFile(new URL("../../agent/tools/task_propose.ts", import.meta.url), "utf8");
  const worker = await readFile(new URL("../../memory/worker/src/index.ts", import.meta.url), "utf8");
  assert.ok(queueTool.includes('memoryRequest("v1/tasks/queue-status")'));
  assert.ok(queueTool.includes("canUseWriteTools(ctx)"));
  assert.ok(proposalTool.includes("only_if_idle: z.boolean().optional()"));
  assert.ok(worker.includes("body.only_if_idle === true"));
  assert.ok(worker.includes('reason_code: "queue_paused"'));
  assert.ok(worker.includes('reason_code: "queue_not_idle"'));
  assert.ok(worker.includes('reason_code: "quota_circuit_open"'));
  assert.ok(worker.includes('reason_code: "local_neuron_budget_reached"'));
  assert.ok(worker.includes("quota_blocked: quotaBlocked"));
  assert.ok(worker.includes("pending_tasks: pending"));
  assert.ok(worker.includes('url.pathname === "/v1/tasks/queue-status"'));
  assert.ok(worker.includes("UPDATE tasks SET next_run_at=created_at WHERE status='queued'"));
  assert.ok(worker.includes("const nextRunAt = approvedGoal ? now : null"));
  assert.ok(worker.includes("next_run_at,checkpoint_summary"));
});

test("scheduled prompt delegates stable safeguards to core instructions; manual prompt retains its full boundary", async () => {
  const instructions = await readFile(new URL("../../agent/instructions.md", import.meta.url), "utf8");
  assert.match(workLoop, /owner alone decides whether to publish/);
  assert.match(workLoop, /owner review/);
  assert.match(workLoop, /canonical core operating instructions/);
  assert.match(workLoop, /WORKSPACE ISOLATION/);
  assert.match(workLoop, /core model\/quota safety rules/);
  for (const [pattern, label] of [
    [/owner alone publishes/i, "owner-only publication"],
    [/contacts prospects\/customers/i, "customer contact"],
    [/handles payments/i, "payment handling"],
    [/fulfills orders/i, "order fulfillment"],
    [/Use genuinely free resources only/i, "free-resource restriction"],
    [/Never access the owner's personal identity/i, "personal identity restriction"],
  ]) assert.match(instructions, pattern, "missing canonical boundary: " + label);
  for (const [pattern, label] of [
    [/Never use owner identity, credentials, accounts/i, "identity and credentials"],
    [/payment handling, financial access, purchases/i, "payment and purchase restrictions"],
    [/spending/i, "spending restriction"],
    [/quota or billing/i, "quota and billing stop"],
    [/owner alone decides whether to publish/i, "owner-only publication"],
  ]) assert.match(manualPrompt, pattern, "manual prompt missing boundary: " + label);
  assert.doesNotMatch(workLoop, /Do not contact prospects or customers/);
  assert.doesNotMatch(workLoop, /accept or handle payments/);
  assert.doesNotMatch(workLoop, /owner has delegated legitimate first-\$100 revenue activity/i);
  assert.doesNotMatch(manualPrompt, /owner has delegated legitimate customer-facing revenue activity/i);
});


test("scheduled work resumes from durable step journals and records completed phases", () => {
  assert.match(prompt, /read_task_steps/);
  assert.match(prompt, /memory_recall/);
  assert.match(prompt, /record_task_step/);
  assert.match(prompt, /stable step_key, UUID idempotency_key/);
  assert.match(prompt, /if unavailable or conflicting, pause/);
  assert.match(prompt, /If the journal write fails after one identical retry/);
});

test("scheduled prompt reuses canonical owner, privacy, and free-resource boundaries", async () => {
  const instructions = await readFile(new URL("../../agent/instructions.md", import.meta.url), "utf8");
  assert.match(prompt, /Follow the canonical core operating instructions/);
  assert.match(prompt, /WORKSPACE ISOLATION/);
  for (const [pattern, label] of [
    [/owner alone publishes/i, "owner-only publication"],
    [/contacts prospects\/customers/i, "customer contact"],
    [/handles payments/i, "payment handling"],
    [/fulfills orders/i, "order fulfillment"],
    [/Use genuinely free resources only/i, "free-resource restriction"],
    [/Never access the owner's personal identity/i, "personal identity restriction"],
  ]) assert.match(instructions, pattern, "missing canonical boundary: " + label);
  assert.doesNotMatch(prompt, /Do not contact prospects or customers/);
  assert.doesNotMatch(prompt, /accept or handle payments/);
});

test("task claiming is restricted to individual approval or the exact approved goal", async () => {
  const tool = await readFile(new URL("../../agent/tools/task_claim_next.ts", import.meta.url), "utf8");
  const worker = await readFile(new URL("../../memory/worker/src/index.ts", import.meta.url), "utf8");
  const heartbeat = await readFile(new URL("../../agent/tools/task_heartbeat.ts", import.meta.url), "utf8");
  const taskList = await readFile(new URL("../../agent/tools/task_list.ts", import.meta.url), "utf8");
  assert.match(tool, /server-enforced approved goal/);
  assert.match(tool, /ebay-inventory-audit-development/);
  assert.match(tool, /eve-digital-product-pipeline/);
  assert.match(tool, /owner alone handles all customer contact/);
  assert.match(tool, /The retired first-\$100 goal is not claimable/);
  assert.match(worker, /goal_id='ebay-inventory-audit-development' AND scope_id='ebay_inventory_audit_development'/);
  assert.match(worker, /goal_id='eve-digital-product-pipeline' AND scope_id='eve_digital_product_pipeline'/);
  assert.match(worker, /owner_approved=1 AND approved_scope NOT LIKE '%products\/ebay-inventory-audit\/%' AND approved_scope NOT LIKE '%products\/digital-products\/%' OR \(goal_id='ebay-inventory-audit-development'/);
  assert.doesNotMatch(worker, /owner_approved=1 OR mission_authorized=1/);
  assert.match(worker, /status='running' AND mission_authorized=0 AND \(owner_approved=1 AND approved_scope NOT LIKE/);
  assert.match(heartbeat, /active goal registry/);
  assert.match(taskList, /active owner-approved goal registry/);
});

test("active mission instructions preserve approved-goal and owner-only boundaries", async () => {
  const instructions = await readFile(new URL("../../agent/instructions.md", import.meta.url), "utf8");
  const mission = await readFile(new URL("../../agent/skills/revenue-mission.md", import.meta.url), "utf8");
  const earnedGrowth = await readFile(new URL("../../agent/skills/earned-growth.md", import.meta.url), "utf8");
  const scheduleDocs = await readFile(new URL("../../docs/phase-4-scheduled-work-loop.md", import.meta.url), "utf8");

  // Runtime goal IDs and project paths are enforced by the Worker registry and
  // task-claim tests above. Mission prose should describe policy, not duplicate
  // implementation identifiers that can change independently.
  for (const source of [instructions, mission, earnedGrowth, scheduleDocs]) {
    assert.match(source, /owner[- ]only|owner handles|owner reviews/i,
      "mission documentation must retain owner control of downstream actions");
    assert.match(source, /research|product pipeline|digital product/i,
      "mission documentation must describe the current product-development work");
  }
  assert.match(
    earnedGrowth,
    /(?:active|currently active).{0,100}(?:server[- ]enforced|worker[- ]enforced).{0,100}approved goal|approved goal.{0,100}(?:server[- ]enforced|worker[- ]enforced)/is,
    "earned-growth instructions must limit execution to a server-enforced approved goal",
  );
  assert.match(
    mission,
    /customer-facing.{0,240}(?:dedicated|enabled|registered|supported).{0,120}(?:approved|authorized|audited).{0,80}(?:runtime )?(?:tool|capability)|(?:tool|capability).{0,120}(?:approved|authorized|audited).{0,120}customer-facing/is,
    "customer-facing actions must require an explicitly authorized runtime capability",
  );
  assert.match(
    instructions,
    /owner alone handles all publication|owner handles all publication|owner alone publishes/i,
    "instructions must reserve publication and downstream commercial actions to the owner",
  );
  assert.match(
    scheduleDocs,
    /exact task type, goal ID, scope ID, and project path/i,
    "schedule documentation must defer authorization to the exact live Worker registry scope",
  );
});
test("waiting task transitions schedule five seconds by default unless explicitly held", async () => {
  const tool = await readFile(new URL("../../agent/tools/task_transition.ts", import.meta.url), "utf8");
  assert.match(tool, /hold_without_schedule: z\.boolean\(\)\.optional\(\)/);
  assert.match(tool, /body\.status === "waiting" \? 5_000 : null/);
  assert.match(tool, /hold_without_schedule === true \? null/);
  assert.match(tool, /Scheduling controls have meaning only for waiting tasks/);
  assert.match(tool, /if \(body\.status === "waiting" && resume_after_seconds !== undefined && resume_after_minutes !== undefined\)/);
  assert.match(tool, /A held waiting task cannot also have a resume delay/);
});

test("Worker authorization excludes commercial and customer-facing task types", async () => {
  const worker = await readFile(new URL("../../memory/worker/src/index.ts", import.meta.url), "utf8");
  const predicates = [...worker.matchAll(/task_type IN \(([^)]*)\) AND (?:t\.)?approved_scope LIKE '%products\/digital-products\/%'/g)];
  assert.equal(predicates.length, 8);
  for (const [, allowed] of predicates) {
    for (const blocked of ["prospecting", "outreach", "sales", "customer_support", "fulfillment", "operations"]) {
      assert.equal(allowed.includes("'" + blocked + "'"), false, blocked);
    }
  }
});


test("legacy first-$100 identifiers do not grant customer-facing or commercial authority", async () => {
  const instructions = await readFile(new URL("../../agent/instructions.md", import.meta.url), "utf8");
  const scheduleDocs = await readFile(new URL("../../docs/phase-4-scheduled-work-loop.md", import.meta.url), "utf8");
  for (const source of [instructions, scheduleDocs]) {
    assert.match(source, /owner[- ]only/i);
    assert.match(source, /does not authorize|does not grant|not authorize|outside Eve's current mission/i);
    assert.doesNotMatch(source, /owner has (?:explicitly )?authorized truthful prospect contact/i);
    assert.doesNotMatch(source, /owner has delegated.*(?:outreach|fulfillment)/i);
    assert.doesNotMatch(source, /owner's first-\$100 delegation authorizes/i);
  }
});


test("scheduled work loop cannot enumerate the queue before claiming", async () => {
  const taskList = await readFile(new URL("../../agent/tools/task_list.ts", import.meta.url), "utf8");
  const access = await readFile(new URL("../../agent/lib/tool-access.ts", import.meta.url), "utf8");
  assert.match(taskList, /defineDynamic/);
  assert.match(taskList, /isScheduledOwnerWorkLoop\(ctx\) \? null : tool/);
  assert.match(access, /export function isScheduledOwnerWorkLoop/);
  assert.match(access, /schedule\?\.definition === "owner-approved-work-loop"/);
  assert.match(taskList, /intentionally hidden from this/);
});
