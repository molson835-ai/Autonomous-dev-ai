import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canUseWriteTools, canUseTaskLifecycleTools, canUseTaskProposalTools, hasExplicitSingleTestTaskLifecycleAuthorization, hasExplicitSingleTestTaskProposalAuthorization, getTaskClaimToolAccessDecision, isExplicitReadOnlyTurn, isScheduledOwnerWorkLoop } from "../agent/lib/tool-access.ts";

process.env.VERCEL_ENV = "production";

const base = { session: { auth: { current: null }, schedule: null }, turn: { input: "Check current status." } };
const scheduleAuth = { authenticator: "app", principalId: "eve:app", principalType: "runtime" };

test("anonymous chat does not receive stateful tools", () => {
  assert.equal(canUseWriteTools(base), false);
});

test("verified owner receives stateful tools outside read-only turns", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const context = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
  };
  assert.equal(canUseWriteTools(context), true);
});


test("Preview and local deployments never receive stateful tools", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  process.env.VERCEL_ENV = "preview";
  const owner = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
  };
  assert.equal(canUseWriteTools(owner), false);
  process.env.VERCEL_ENV = "production";
});

test("trusted Vercel service principal retains internal work-loop tools", () => {
  const service = {
    ...base,
    session: { auth: { current: { authenticator: "vercel-oidc", principalType: "service", principalId: "deployment" } } },
  };
  assert.equal(canUseWriteTools(service), true);
});

test("only the owner-approved work-loop schedule with Eve app identity receives scheduled write tools", () => {
  const authorized = {
    ...base,
    session: { auth: { current: scheduleAuth }, schedule: { definition: "owner-approved-work-loop" } },
  };
  assert.equal(canUseWriteTools(authorized), true);
});

test("an arbitrary schedule cannot obtain stateful tools", () => {
  const arbitrarySchedule = {
    ...base,
    session: { auth: { current: scheduleAuth }, schedule: { definition: "unrelated-maintenance" } },
  };
  assert.equal(canUseWriteTools(arbitrarySchedule), false);
});

test("schedule metadata without Eve's framework app identity cannot obtain stateful tools", () => {
  const userPrincipal = {
    ...base,
    session: {
      auth: { current: null },
      schedule: { definition: "owner-approved-work-loop" },
    },
  };
  const wrongAppPrincipal = {
    ...base,
    session: {
      auth: { current: { authenticator: "app", principalType: "runtime", principalId: "other:app" } },
      schedule: { definition: "owner-approved-work-loop" },
    },
  };
  assert.equal(canUseWriteTools(userPrincipal), false);
  assert.equal(canUseWriteTools(wrongAppPrincipal), false);
});

test("Eve app identity without the approved schedule cannot obtain stateful tools", () => {
  const appWithoutSchedule = {
    ...base,
    session: { auth: { current: scheduleAuth }, schedule: null },
  };
  assert.equal(canUseWriteTools(appWithoutSchedule), false);
});

test("explicit read-only request overrides owner, service, and scheduled permissions", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const owner = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input: "Perform a read-only check. Do not write anything." },
  };
  const service = {
    ...base,
    session: { auth: { current: { authenticator: "vercel-oidc", principalType: "service", principalId: "deployment" } } },
    turn: { input: "Read-only diagnostic only." },
  };
  const scheduled = {
    ...base,
    session: { auth: { current: scheduleAuth }, schedule: { definition: "owner-approved-work-loop" } },
    turn: { input: "Read-only diagnostic only." },
  };
  assert.equal(canUseWriteTools(owner), false);
  assert.equal(canUseWriteTools(service), false);
  assert.equal(canUseWriteTools(scheduled), false);
});

test("read-only detection handles structured message content", () => {
  assert.equal(isExplicitReadOnlyTurn([{ type: "text", text: "Please do not save or modify anything." }]), true);
  assert.equal(isExplicitReadOnlyTurn({ content: [{ text: "This is a read-only audit." }] }), true);
  assert.equal(isExplicitReadOnlyTurn("Continue approved work and record the verified result."), false);
});

test("one explicitly authorized memory write is not blocked by limits on other records", () => {
  const prompt = [
    "I explicitly authorize one controlled persistent-memory connectivity test.",
    'Generate one experience record using "memory_record_experience".',
    "Do not create another record if the first write succeeds.",
    "Do not modify, approve, delete, or overwrite any other memory.",
    "Do not perform any unrelated tasks.",
  ].join("\n");
  assert.equal(isExplicitReadOnlyTurn(prompt), false);
});

test("protecting existing records does not block an authorized append-only test record", () => {
  const prompt = [
    "I explicitly authorize one controlled persistent-memory acceptance test.",
    "Create exactly one new synthetic test record.",
    "Do not modify existing records.",
  ].join("\n");
  assert.equal(isExplicitReadOnlyTurn(prompt), false);
});

test("a global no-write instruction still overrides a bounded write authorization", () => {
  const prompt = [
    "I explicitly authorize one controlled persistent-memory connectivity test.",
    'Generate one experience record using "memory_record_experience".',
    "Do not write anything in this turn.",
  ].join("\n");
  assert.equal(isExplicitReadOnlyTurn(prompt), true);
});

test("creating records remains blocked when the instruction also protects existing records", () => {
  assert.equal(isExplicitReadOnlyTurn("Do not create or modify any existing records."), true);
});

test("only the exact framework-owned schedule is classified as the scheduled work loop", () => {
  const scheduled = {
    ...base,
    session: { auth: { current: scheduleAuth }, schedule: { definition: "owner-approved-work-loop" } },
  };
  const wrongSchedule = {
    ...scheduled,
    session: { ...scheduled.session, schedule: { definition: "other-schedule" } },
  };
  const wrongPrincipal = {
    ...scheduled,
    session: { auth: { current: { ...scheduleAuth, principalId: "other:app" } }, schedule: scheduled.session.schedule },
  };
  assert.equal(isScheduledOwnerWorkLoop(scheduled), true);
  assert.equal(isScheduledOwnerWorkLoop(wrongSchedule), false);
  assert.equal(isScheduledOwnerWorkLoop(wrongPrincipal), false);
  assert.equal(isScheduledOwnerWorkLoop(base), false);
});


test("a scoped prohibition on creating goals does not become a blanket read-only instruction", () => {
  assert.equal(isExplicitReadOnlyTurn("Do not create or widen a goal."), false);
  assert.equal(isExplicitReadOnlyTurn("Do not create or change accounts."), false);
  assert.equal(isExplicitReadOnlyTurn("Do not write anything in this turn."), true);
});

test("the real scheduled prompt preserves task-claim tool visibility for the authorized schedule identity", () => {
  const prompt = readFileSync(new URL("../agent/prompts/owner-approved-work-loop.ts", import.meta.url), "utf8");
  const scheduled = {
    session: { auth: { current: scheduleAuth }, schedule: { definition: "owner-approved-work-loop" } },
    turn: { input: prompt },
  };
  assert.deepEqual(getTaskClaimToolAccessDecision(scheduled), {
    allowed: true,
    reason: "scheduled_owner_work_loop",
  });
  assert.equal(canUseWriteTools(scheduled), true);
});

test("task-claim tool visibility fails closed with actionable non-sensitive reasons", () => {
  const scheduled = {
    session: { auth: { current: scheduleAuth }, schedule: { definition: "owner-approved-work-loop" } },
    turn: { input: "Continue the scheduled work loop." },
  };
  const readOnly = { ...scheduled, turn: { input: "Read-only diagnostic; do not write anything." } };
  const wrongSchedule = {
    ...scheduled,
    session: { ...scheduled.session, schedule: { definition: "unrelated-maintenance" } },
  };
  assert.deepEqual(getTaskClaimToolAccessDecision(readOnly), {
    allowed: false,
    reason: "explicit_read_only_turn",
  });
  assert.deepEqual(getTaskClaimToolAccessDecision(wrongSchedule), {
    allowed: false,
    reason: "unauthorized_principal",
  });
});

test("task-claim resolver emits only safe visibility reason telemetry", async () => {
  const source = readFileSync(new URL("../agent/tools/task_claim_next.ts", import.meta.url), "utf8");
  assert.match(source, /getTaskClaimToolAccessDecision\(ctx\)/);
  assert.match(source, /EVE_TASK_CLAIM_TOOL_RESOLUTION/);
  assert.match(source, /allowed: decision\.allowed \|\| canUseTaskLifecycleTools\(ctx\)/);
  assert.match(source, /reason: decision\.allowed \? decision\.reason/);
  assert.match(source, /environment: process\.env\.VERCEL_ENV/);
  assert.doesNotMatch(source, /console\.info\([^;]*(?:prompt|principalId|task\.id)/s);
});


test("one explicitly authorized eBay test task exposes only task lifecycle tools during read-only repository inspection", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = [
    "Repository inspection is read-only. Do not modify files or create commits.",
    "You are authorized to create exactly one new test task.",
    "You are authorized to use the normal production task-claim and task-checkpoint lifecycle operations.",
    "Task type: testing.",
    "Approved goal: ebay-inventory-audit-development.",
    "Approved path: products/ebay-inventory-audit/.",
  ].join("\n");
  const context = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input: prompt },
  };
  assert.equal(isExplicitReadOnlyTurn(prompt), true);
  assert.equal(canUseWriteTools(context), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt), true);
  assert.equal(canUseTaskLifecycleTools(context), true);
});

test("task lifecycle exception fails closed without exact scope, owner identity, or one-task authorization", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = "Repository inspection is read-only. You are authorized to create exactly one new test task and use the normal production task-claim and task-checkpoint lifecycle operations. Task type: testing. Approved goal: ebay-inventory-audit-development. Approved path: products/ebay-inventory-audit/.";
  const owner = { ...base, session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } }, turn: { input: prompt } };
  const anonymous = { ...owner, session: { auth: { current: null } } };
  const broad = { ...owner, turn: { input: prompt.replace("exactly one", "several") } };
  const wrongScope = { ...owner, turn: { input: prompt.replace("products/ebay-inventory-audit/", "products/digital-products/") } };
  assert.equal(canUseTaskLifecycleTools(anonymous), false);
  assert.equal(canUseTaskLifecycleTools(broad), false);
  assert.equal(canUseTaskLifecycleTools(wrongScope), false);
});


test("the owner's exact single-prompt authorization exposes the bounded task lifecycle", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = [
    "OWNER AUTHORIZATION — ONE CONTROLLED PRODUCTION TEST",
    "I explicitly authorize exactly ONE production test task.",
    'Task type: "testing" Goal: "ebay-inventory-audit-development" Approved project path: "products/ebay-inventory-audit/"',
    "Verify the production task lifecycle and automatic continuation behavior following the deployments.",
    "First discover task_claim_next using eve__search; invoke it exactly once using eve__tool.",
    "Do not call task_list or enumerate the queue. Do not create additional tasks.",
    "Follow the normal production task lifecycle and checkpoint operations.",
    "Stop if authorization, scope, or budget checks fail.",
    "No purchases, spending, publishing, customer contact, or unrelated changes are authorized.",
  ].join("\n");
  const context = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input: prompt },
  };
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt), true);
  assert.equal(canUseTaskLifecycleTools(context), true);
  assert.equal(canUseWriteTools(context), false);
});

test("single-test lifecycle authorization rejects altered goal, path, task type, or multiple tasks", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = [
    "I explicitly authorize exactly ONE new production test task.",
    'Task type: "testing" Goal: "ebay-inventory-audit-development" Approved project path: "products/ebay-inventory-audit/"',
    "Follow the normal production task lifecycle and checkpoint operations.",
  ].join("\n");
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("exactly ONE", "multiple")), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("ebay-inventory-audit-development", "eve-digital-product-pipeline")), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("products/ebay-inventory-audit/", "products/digital-products/")), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace('"testing"', '"research"')), false);
});
test("single-test authorization accepts the owner's exact production-test wording without requiring the word new", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = [
    "I explicitly authorize exactly ONE production test task.",
    'Task type: "testing" Goal: "ebay-inventory-audit-development" Scope: "ebay_inventory_audit_development" Project path: "products/ebay-inventory-audit/"',
    "Verify the task lifecycle, checkpoint persistence, and automatic continuation.",
  ].join("\n");
  const owner = { ...base, session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } }, turn: { input: prompt } };
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt), true);
  assert.equal(canUseTaskLifecycleTools(owner), true);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("exactly ONE", "exactly TWO")), false);
});


test("one explicitly authorized digital-product test task exposes only task lifecycle tools during read-only inspection", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = [
    "Repository inspection is read-only. Do not modify files or create commits.",
    "I explicitly authorize exactly ONE new production test task.",
    'Task type: "testing" Goal: "eve-digital-product-pipeline" Scope: "eve_digital_product_pipeline" Approved project path: "products/digital-products/"',
    "Use the normal production task lifecycle and checkpoint operations.",
    "Do not create additional tasks or enumerate the queue.",
  ].join("\\n");
  const owner = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input: prompt },
  };
  assert.equal(isExplicitReadOnlyTurn(prompt), true);
  assert.equal(canUseWriteTools(owner), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt), true);
  assert.equal(canUseTaskLifecycleTools(owner), true);
});

test("digital-product lifecycle exception fails closed for mismatched goal/path or missing one-task authorization", () => {
  const prompt = "I explicitly authorize exactly ONE new production test task. Task type: testing. Goal: eve-digital-product-pipeline. Approved project path: products/digital-products/. Use the task lifecycle and checkpoint operations.";
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("products/digital-products/", "products/ebay-inventory-audit/")), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("eve-digital-product-pipeline", "ebay-inventory-audit-development")), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("exactly ONE", "exactly TWO")), false);
  assert.equal(hasExplicitSingleTestTaskLifecycleAuthorization(prompt.replace("Task type: testing", "Task type: research")), false);
});


test("one explicitly authorized digital-product task proposal exposes proposal creation only", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const prompt = [
    "Repository inspection is read-only. Do not modify files or create commits.",
    "Create a new, separate task proposal for the XLSX acceptance test.",
    'Task type: "testing" Goal: "eve-digital-product-pipeline" Scope: "eve_digital_product_pipeline" Approved project path: "products/digital-products/"',
    "Proposal only; do not claim or execute the task.",
  ].join("\n");
  const owner = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input: prompt },
  };
  assert.equal(isExplicitReadOnlyTurn(prompt), true);
  assert.equal(canUseWriteTools(owner), false);
  assert.equal(hasExplicitSingleTestTaskProposalAuthorization(prompt), true);
  assert.equal(canUseTaskProposalTools(owner), true);
  assert.equal(canUseTaskLifecycleTools(owner), false);
});

test("digital-product proposal exception rejects mismatched goal/path, broad task count, or non-testing type", () => {
  const prompt = "Create exactly one new test task proposal. Task type: testing. Goal: eve-digital-product-pipeline. Approved project path: products/digital-products/.";
  assert.equal(hasExplicitSingleTestTaskProposalAuthorization(prompt.replace("products/digital-products/", "products/ebay-inventory-audit/")), false);
  assert.equal(hasExplicitSingleTestTaskProposalAuthorization(prompt.replace("eve-digital-product-pipeline", "ebay-inventory-audit-development")), false);
  assert.equal(hasExplicitSingleTestTaskProposalAuthorization(prompt.replace("exactly one", "several")), false);
  assert.equal(hasExplicitSingleTestTaskProposalAuthorization(prompt.replace("Task type: testing", "Task type: research")), false);
});
