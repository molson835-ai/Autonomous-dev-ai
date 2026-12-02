import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SOURCE_DEFINED_TOOL_NAMES } from "../../agent/lib/runtime-diagnostics.mjs";

const schedule = await readFile(new URL("../../agent/schedules/owner-approved-work-loop.ts", import.meta.url), "utf8");

test("scheduled work loop respects the configured daily schedule", () => {
  assert.ok(schedule.includes('cron: "0 14 * * *"'));
});

test("Eve's source tool inventory has no external sales or payment tools", () => {
  const prohibited = SOURCE_DEFINED_TOOL_NAMES.filter(name =>
    /(outreach|send_message|send_email|publish|listing|payment|checkout|place_order|fulfill_order)/i.test(name)
  );
  assert.deepEqual(prohibited, []);
});

test("task claiming is restricted by the Worker to approved goal and scope", async () => {
  const worker = await readFile(new URL("../../memory/worker/src/index.ts", import.meta.url), "utf8");
  assert.match(worker, /goal_id='ebay-inventory-audit-development' AND scope_id='ebay_inventory_audit_development'/);
  assert.match(worker, /goal_id='first-100-revenue-development' AND scope_id='first_100_revenue_development'/);
  assert.match(worker, /owner_approved=1 OR \(t\.goal_id='ebay-inventory-audit-development'/);
  assert.doesNotMatch(worker, /owner_approved=1 OR mission_authorized=1/);
  assert.match(worker, /status='running' AND mission_authorized=0 AND \(owner_approved=1 OR/);
});

test("waiting task transitions retain bounded scheduling semantics", async () => {
  const tool = await readFile(new URL("../../agent/tools/task_transition.ts", import.meta.url), "utf8");
  assert.match(tool, /hold_without_schedule: z\.boolean\(\)\.optional\(\)/);
  assert.match(tool, /body\.status === "waiting" \? 5_000 : null/);
  assert.match(tool, /hold_without_schedule === true \? null/);
  assert.match(tool, /Scheduling controls have meaning only for waiting tasks/);
  assert.match(tool, /A held waiting task cannot also have a resume delay/);
});
