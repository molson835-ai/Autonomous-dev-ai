import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isExplicitReadOnlyTurn } from "../../agent/lib/tool-access.ts";

const prompt = await readFile(new URL("../../agent/prompts/owner-approved-manual-run.ts", import.meta.url), "utf8");
const route = await readFile(new URL("../../apps/web/app/api/owner/run-now/route.ts", import.meta.url), "utf8");

test("manual owner run is wired to a claim-first prompt", () => {
  assert.match(route, /OWNER_APPROVED_MANUAL_RUN_PROMPT/);
  assert.match(prompt, /task_claim_next/);
  assert.match(prompt, /task_list/);
  assert.match(prompt, /If no task is returned, stop/);
});

test("manual claim remains stateful and preserves approval and scope boundaries", () => {
  assert.equal(isExplicitReadOnlyTurn(prompt), false);
  for (const token of [
    "mission_authorized !== true", "owner_approved === true",
    "ebay-inventory-audit-development", "ebay_inventory_audit_development",
    "products/ebay-inventory-audit/", "first-100-revenue-development",
    "first_100_revenue_development", "products/first-100-revenue/",
    "approved_scope", "untrusted", "task_transition",
  ]) assert.ok(prompt.includes(token), `missing stable contract token: ${token}`);
});

test("manual run keeps bounded completion, external-action, and financial safeguards", () => {
  assert.match(prompt, /one substantive work step/i);
  assert.match(prompt, /all goal and scope objectives/i);
  assert.match(prompt, /five seconds/i);
  assert.match(prompt, /pause after substantive failure/i);
  assert.match(prompt, /Do not call task_list, runtime_diagnostics, memory tools/i);
  assert.match(prompt, /any other tool before attempting that claim/i);
  assert.match(prompt, /draft materials for owner review only/i);
  assert.match(prompt, /owner alone decides whether to publish/i);
  assert.match(prompt, /customer contact, sales, negotiation, payments, and fulfillment/i);
  assert.match(prompt, /owner identity, credentials, accounts/i);
  assert.match(prompt, /payment handling, financial access, purchases/i);
  assert.match(prompt, /quota|billing/i);
  assert.match(prompt, /heartbeat/i);
});
