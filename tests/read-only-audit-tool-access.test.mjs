import test from "node:test";
import assert from "node:assert/strict";
import {
  canUseTaskLifecycleTools,
  canUseTaskProposalTools,
  getTaskClaimToolAccessDecision,
} from "../agent/lib/tool-access.ts";

process.env.VERCEL_ENV = "production";
process.env.OWNER_GITHUB_ID = "341732270";

const owner = {
  session: {
    auth: {
      current: {
        authenticator: "github-owner",
        principalType: "user",
        principalId: "341732270",
      },
    },
    schedule: null,
  },
};

test("strictly read-only audit cannot expose task claim, lifecycle, or proposal tools", () => {
  const input = [
    "Perform a strictly read-only inspection of task pause/resume/cancel controls.",
    "Do not claim tasks, change task state, write memory, deploy, or call external APIs.",
  ].join("\n");
  const context = { ...owner, turn: { input } };

  assert.deepEqual(getTaskClaimToolAccessDecision(context), {
    allowed: false,
    reason: "explicit_read_only_turn",
  });
  assert.equal(canUseTaskLifecycleTools(context), false);
  assert.equal(canUseTaskProposalTools(context), false);
});

test("a task proposal requires its own exact authorization and cannot be inferred from an audit request", () => {
  const input = [
    "Audit the task controls and report the relevant tests.",
    "Do not claim tasks or modify state.",
  ].join("\n");
  const context = { ...owner, turn: { input } };

  assert.equal(canUseTaskLifecycleTools(context), false);
  assert.equal(canUseTaskProposalTools(context), false);
});
