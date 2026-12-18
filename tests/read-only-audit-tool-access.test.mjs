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
    "Perform a strictly read-only audit of the task controls and report the relevant tests.",
    "Do not claim tasks or modify state.",
  ].join("\n");
  const context = { ...owner, turn: { input } };

  assert.equal(canUseTaskLifecycleTools(context), false);
  assert.equal(canUseTaskProposalTools(context), false);
});

test("scheduled work-loop prompt forbids unauthorized QA tasks and repeated continuation polling", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const prompt = await readFile(
    fileURLToPath(new URL("../agent/prompts/owner-approved-work-loop.ts", import.meta.url)),
    "utf8",
  );
  assert.match(prompt, /diagnostic audit explicitly limited to inspection must never create, propose, claim, or launch a QA task/i);
  assert.match(prompt, /do not poll, wait repeatedly, or request repeated continuation approvals/i);
  assert.match(prompt, /end the invocation so the durable scheduler or owner can decide the next step/i);
});
