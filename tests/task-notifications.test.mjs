import test from "node:test";
import assert from "node:assert/strict";
import { getTaskStatusNotifications } from "../apps/web/lib/task-notifications.mjs";

test("notifies only when an existing task transitions to a reviewable terminal status", () => {
  const previous = new Map([
    ["success-1", "running"],
    ["failed-1", "running"],
    ["paused-1", "waiting"],
    ["waiting-1", "running"],
  ]);
  const tasks = [
    { id: "success-1", title: "Build product", status: "succeeded", result_summary: "Verified output" },
    { id: "failed-1", title: "Run checks", status: "failed", checkpoint_summary: "Test failure" },
    { id: "paused-1", title: "Needs owner", status: "paused", checkpoint_summary: "Approval required" },
    { id: "waiting-1", title: "Continue later", status: "waiting" },
    { id: "new-terminal", title: "Old completed task", status: "succeeded" },
  ];
  const notifications = getTaskStatusNotifications(previous, tasks);
  assert.deepEqual(notifications.map(item => [item.taskId, item.status, item.summary]), [
    ["success-1", "succeeded", "Verified output"],
    ["failed-1", "failed", "Test failure"],
    ["paused-1", "paused", "Approval required"],
  ]);
  assert.equal(new Set(notifications.map(item => item.key)).size, notifications.length);
});

test("does not notify for unchanged states, running transitions, or newly created tasks", () => {
  const previous = new Map([["same", "succeeded"], ["running", "queued"]]);
  const tasks = [
    { id: "same", title: "Already done", status: "succeeded" },
    { id: "running", title: "Started", status: "running" },
    { id: "new", title: "New task", status: "failed" },
  ];
  assert.deepEqual(getTaskStatusNotifications(previous, tasks), []);
});
