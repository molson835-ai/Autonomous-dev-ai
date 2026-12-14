import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canUseTaskLifecycleTools, canUseWriteTools, getTaskClaimToolAccessDecision, getTaskLifecycleToolAccessDecision, isExplicitReadOnlyTurn, isScheduledOwnerWorkLoop } from "../agent/lib/tool-access.ts";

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
  assert.match(source, /allowed: decision\.allowed/);
  assert.match(source, /reason: decision\.reason/);
  assert.match(source, /environment: process\.env\.VERCEL_ENV/);
  assert.doesNotMatch(source, /console\.info\([^;]*(?:prompt|principalId|task\.id)/s);
});


test("explicit owner-authorized task lifecycle remains available during repository-only inspection", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const owner = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input: [
      "I explicitly authorize creation of exactly one bounded testing task.",
      "Keep repository access to inspection only.",
      "Do not modify files or existing tasks.",
    ].join("\\n") },
  };
  assert.equal(isExplicitReadOnlyTurn(owner.turn.input), true);
  assert.equal(canUseTaskLifecycleTools(owner), true);
  assert.deepEqual(getTaskLifecycleToolAccessDecision(owner), {
    allowed: true,
    reason: "explicit_task_lifecycle_authorization",
  });
  assert.equal(canUseWriteTools(owner), false);
});

test("task lifecycle exception does not apply to non-owner principals or unrestricted write prohibitions", () => {
  process.env.OWNER_GITHUB_ID = "341732270";
  const input = [
    "I explicitly authorize creation of exactly one bounded testing task.",
    "Keep repository access to inspection only.",
    "Do not write anything in this turn.",
  ].join("\\n");
  const owner = {
    ...base,
    session: { auth: { current: { authenticator: "github-owner", principalType: "user", principalId: "341732270" } } },
    turn: { input },
  };
  const anonymous = { ...owner, session: { auth: { current: null } } };
  assert.equal(canUseTaskLifecycleTools(owner), false);
  assert.equal(canUseTaskLifecycleTools(anonymous), false);
});

test("task lifecycle resolver is used only by task proposal, claim, heartbeat, and transition tools", () => {
  for (const path of [
    "../agent/tools/task_propose.ts",
    "../agent/tools/task_heartbeat.ts",
    "../agent/tools/task_transition.ts",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(source, /canUseTaskLifecycleTools\\(ctx\\)/, path);
  }
  const claimTool = readFileSync(new URL("../agent/tools/task_claim_next.ts", import.meta.url), "utf8");
  assert.match(claimTool, /getTaskLifecycleToolAccessDecision\\(ctx\\)/);
  const unrelatedWriteTool = readFileSync(new URL("../agent/tools/create_product_package.ts", import.meta.url), "utf8");
  assert.match(unrelatedWriteTool, /canUseWriteTools\\(ctx\\)/);
  assert.doesNotMatch(unrelatedWriteTool, /canUseTaskLifecycleTools/);
});
