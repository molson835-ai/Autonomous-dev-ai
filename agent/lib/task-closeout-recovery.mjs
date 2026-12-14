import { isTaskAuthorized } from "./task-lifecycle.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NON_WORK_TOOLS = new Set([
  "task_claim_next",
  // Tool discovery is metadata-only and must never count as task progress.
  "eve__search",
  "task_heartbeat",
  "task_transition",
  "task_list",
  "runtime_diagnostics",
  "memory_recall",
  "memory_record_experience",
]);

const SAFE_LABEL = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

function safeLabel(value, fallback) {
  return typeof value === "string" && SAFE_LABEL.test(value) ? value : fallback;
}

function recoveryDiagnostics(turnCalls, outcome) {
  const calls = turnCalls.slice(0, 12).map(call => {
    const name = safeLabel(call?.name, "unknown_tool");
    const state = safeLabel(call?.state, "unknown");
    const errorName = call?.state === "failed"
      ? safeLabel(call?.error?.name ?? call?.errorName, "error_details_unavailable")
      : null;
    return name + "[" + state + "]" + (errorName ? "{" + errorName + "}" : "");
  });
  const workCalls = turnCalls.filter(call => !NON_WORK_TOOLS.has(call?.name));
  const completedWork = workCalls.filter(call => call?.state === "completed").length;
  const failedWork = workCalls.filter(call => call?.state === "failed").length;
  const outcomeLabel = safeLabel(outcome, "unknown");
  return [
    "Recovery diagnostics (safe metadata only):",
    "turn_outcome=" + outcomeLabel + ";",
    "tool_calls=" + (calls.length ? calls.join(", ") : "none") + ";",
    "substantive_work_completed=" + completedWork + ";",
    "substantive_work_failed=" + failedWork + ".",
    "Tool arguments, outputs, raw error messages, credentials, and user content are intentionally excluded.",
  ].join(" ");
}

/**
 * Decide whether a settled Eve turn needs a deterministic task checkpoint.
 * The helper never infers task success and never retries an attempted transition.
 * Recovery metadata contains tool names/states and error class names only; it
 * never persists tool arguments, outputs, or raw error messages.
 */
export function recoverableTaskCloseout({
  calls,
  outcome,
  sessionId,
  turnId,
}) {
  if (!Array.isArray(calls) || typeof sessionId !== "string" || !sessionId ||
      typeof turnId !== "string" || !turnId) return null;

  const turnCalls = calls.filter(call => call?.turnId === turnId && call?.kind === "tool");
  // A successful transition is authoritative. A failed transition is not:
  // recover it after the turn settles so one malformed closeout cannot strand
  // a claimed task until its stale lease expires.
  if (turnCalls.some(call => call.name === "task_transition" && call.state === "completed")) return null;

  const claims = turnCalls.filter(call => call.name === "task_claim_next");
  if (claims.length !== 1 || claims[0].state !== "completed") return null;

  const task = claims[0].output?.task;
  if (!task || !UUID.test(task.id ?? "") || task.status !== "running" ||
      !isTaskAuthorized(task) || task.mission_authorized !== false ||
      !Number.isInteger(task.step_count) || !Number.isInteger(task.max_steps) ||
      !Number.isInteger(task.attempt_count) || !Number.isInteger(task.max_attempts)) {
    return null;
  }

  const workCalls = turnCalls.filter(call => !NON_WORK_TOOLS.has(call.name));
  const hasCompletedWork = workCalls.some(call => call.state === "completed");
  const hasFailedWork = workCalls.some(call => call.state === "failed");
  // Tool discovery is a safe preparation step: if a turn ends after discovery,
  // the next bounded session can continue without asking the owner to resume.
  const preparationCalls = turnCalls.filter(call => call.name === "eve__search");
  const hasCompletedPreparation = preparationCalls.some(call => call.state === "completed");
  const hasFailedPreparation = preparationCalls.some(call => call.state === "failed");
  // A provider/model turn can fail after a work tool has already completed.
  // Continue from that checkpoint rather than making the owner resume manually.
  // Never continue after a failed substantive call or an explicit cancellation.
  const recoverableOutcome = outcome === "completed" || outcome === "failed";
  const hasSafeProgress = hasCompletedWork || hasCompletedPreparation;
  const canContinue = recoverableOutcome && hasSafeProgress &&
    !hasFailedWork && !hasFailedPreparation &&
    task.step_count < task.max_steps && task.attempt_count < task.max_attempts;

  const status = canContinue ? "waiting" : "paused";
  const checkpointSummary = [
    "Automatic safety checkpoint: the Eve turn settled after claiming this individually owner-approved or server-authorized goal task but before calling task_transition.",
    "This is not evidence of task completion and does not certify the preceding work; inspect the prior tool results before continuing.",
    `Recovery trace: session ${sessionId}, turn ${turnId}.`,
    recoveryDiagnostics(turnCalls, outcome),
    canContinue
      ? "A completed work call or successful tool-discovery call was recorded; no substantive work or discovery call failed. Schedule the next bounded step."
      : "Automatic continuation was withheld because the turn was cancelled, no safe work or discovery progress was recorded, a substantive work or discovery call failed, or a task budget was exhausted. Owner review is required.",
  ].join(" ");

  return {
    taskId: task.id,
    status,
    ...(canContinue ? { resumeAfterSeconds: 5 } : {}),
    checkpointSummary,
  };
}
