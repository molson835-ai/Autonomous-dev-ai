import test from "node:test";
import assert from "node:assert/strict";
import { recoverableTaskCloseout } from "../../agent/lib/task-closeout-recovery.mjs";

const task = {
  id: "32230f80-cd29-4c76-b0aa-0aa95166850a",
  status: "running",
  owner_approved: true,
  mission_authorized: false,
  step_count: 3,
  max_steps: 10,
  attempt_count: 0,
  max_attempts: 3,
};

function call(name, overrides = {}) {
  return {
    name,
    kind: "tool",
    state: "completed",
    turnId: "turn-1",
    output: {},
    ...overrides,
  };
}

function scenario({ calls = [], outcome = "completed" } = {}) {
  return recoverableTaskCloseout({
    calls,
    outcome,
    sessionId: "session-123",
    turnId: "turn-1",
  });
}

test("automatically checkpoints a claimed approved task after useful completed work omits closeout", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("research_revenue_opportunity", { output: { leads: [] } }),
    ],
  });

  assert.equal(result.taskId, task.id);
  assert.equal(result.status, "waiting");
  assert.equal(result.resumeAfterSeconds, 5);
  assert.match(result.checkpointSummary, /automatic safety checkpoint/i);
  assert.match(result.checkpointSummary, /not evidence of task completion/i);
  assert.match(result.checkpointSummary, /session-123/);
  assert.match(result.checkpointSummary, /turn-1/);
});

test("continues after a failed model turn when the substantive work call completed safely", () => {
  const result = scenario({
    outcome: "failed",
    calls: [
      call("task_claim_next", { output: { task } }),
      call("research_revenue_opportunity"),
    ],
  });

  assert.equal(result.status, "waiting");
  assert.equal(result.resumeAfterSeconds, 5);
  assert.match(result.checkpointSummary, /turn_outcome=failed/);
  assert.match(result.checkpointSummary, /schedule the next bounded step/i);
});

test("does not continue after an explicit cancellation, even if work completed", () => {
  const result = scenario({
    outcome: "cancelled",
    calls: [
      call("task_claim_next", { output: { task } }),
      call("research_revenue_opportunity"),
    ],
  });

  assert.equal(result.status, "paused");
  assert.equal(result.resumeAfterSeconds, undefined);
});

test("pauses when a claimed task has no completed substantive work", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("task_heartbeat"),
    ],
  });

  assert.equal(result.status, "paused");
});

test("continues after successful tool discovery without counting it as substantive work", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("eve__search", { output: { tools: ["create_product_package"] } }),
    ],
  });

  assert.equal(result.status, "waiting");
  assert.equal(result.resumeAfterSeconds, 5);
  assert.match(result.checkpointSummary, /substantive_work_completed=0/);
  assert.match(result.checkpointSummary, /successful tool-discovery call/i);
});

test("continues after failed turn outcome when tool discovery succeeded and no work failed", () => {
  const result = scenario({
    outcome: "failed",
    calls: [
      call("task_claim_next", { output: { task } }),
      call("eve__search", { output: { tools: ["create_product_package"] } }),
    ],
  });

  assert.equal(result.status, "waiting");
  assert.equal(result.resumeAfterSeconds, 5);
});

test("pauses when a substantive work call failed, even if another work call completed", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("research_sources", { state: "failed" }),
      call("research_revenue_opportunity"),
    ],
  });

  assert.equal(result.status, "paused");
  assert.equal(result.resumeAfterSeconds, undefined);
});

test("recovers a failed task_transition attempt after completed work", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("research_revenue_opportunity"),
      call("task_transition", { state: "failed" }),
    ],
  });

  assert.equal(result.taskId, task.id);
  assert.equal(result.status, "waiting");
  assert.equal(result.resumeAfterSeconds, 5);
});

test("includes safe tool names, states, and error classes without persisting raw error text", () => {
  const result = scenario({
    outcome: "failed",
    calls: [
      call("task_claim_next", { output: { task } }),
      call("runtime_diagnostics", { output: { toolCount: 27 } }),
      call("research_sources", {
        state: "failed",
        error: { name: "FetchTimeoutError", message: "Authorization: Bearer do-not-store-this-secret" },
      }),
    ],
  });

  assert.equal(result.status, "paused");
  assert.match(result.checkpointSummary, /turn_outcome=failed/);
  assert.match(result.checkpointSummary, /task_claim_next\[completed\]/);
  assert.match(result.checkpointSummary, /research_sources\[failed\]\{FetchTimeoutError\}/);
  assert.match(result.checkpointSummary, /substantive_work_completed=0/);
  assert.match(result.checkpointSummary, /substantive_work_failed=1/);
  assert.doesNotMatch(result.checkpointSummary, /do-not-store-this-secret|Authorization|Bearer/);
  assert.match(result.checkpointSummary, /arguments, outputs, raw error messages/);
});

test("does not recover when task_transition completed successfully", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("research_revenue_opportunity"),
      call("task_transition", { state: "completed" }),
    ],
  });

  assert.equal(result, null);
});

test("does not recover a claim unless owner approval and mission authorization are exact", () => {
  for (const unsafeTask of [
    { ...task, owner_approved: false },
    { ...task, owner_approved: undefined },
    { ...task, mission_authorized: true },
    { ...task, mission_authorized: undefined },
    { ...task, status: "waiting" },
  ]) {
    assert.equal(scenario({
      calls: [
        call("task_claim_next", { output: { task: unsafeTask } }),
        call("research_revenue_opportunity"),
      ],
    }), null);
  }
});

test("does not recover ambiguous multiple claims or a missing task result", () => {
  assert.equal(scenario({
    calls: [
      call("task_claim_next", { output: { task } }),
      call("task_claim_next", { output: { task } }),
      call("research_revenue_opportunity"),
    ],
  }), null);
  assert.equal(scenario({
    calls: [call("task_claim_next", { output: { task: null } })],
  }), null);
});

test("ignores calls from other turns when deciding whether closeout was omitted", () => {
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task }, turnId: "old-turn" }),
      call("research_revenue_opportunity"),
    ],
  });

  assert.equal(result, null);
});

test("pauses at exhausted progress or stale-attempt budget", () => {
  for (const exhaustedTask of [
    { ...task, step_count: 10 },
    { ...task, attempt_count: 3 },
  ]) {
    const result = scenario({
      calls: [
        call("task_claim_next", { output: { task: exhaustedTask } }),
        call("research_revenue_opportunity"),
      ],
    });
    assert.equal(result.status, "paused");
    assert.equal(result.resumeAfterSeconds, undefined);
  }
});

test("automatically checkpoints a claimed approved-goal task without individual owner approval", () => {
  const goalTask = {
    ...task,
    owner_approved: false,
    task_type: "development",
    goal_id: "ebay-inventory-audit-development",
    scope_id: "ebay_inventory_audit_development",
    approved_scope: "Internal work only under products/ebay-inventory-audit/.",
  };
  const result = scenario({
    calls: [
      call("task_claim_next", { output: { task: goalTask } }),
      call("repository_readonly", { output: { content: "verified source" } }),
    ],
  });
  assert.equal(result.taskId, goalTask.id);
  assert.equal(result.status, "waiting");
  assert.equal(result.resumeAfterSeconds, 5);
});
