const ALERT_STATUSES = new Set(["succeeded", "failed", "paused"]);

/**
 * Build one notification for each newly observed owner-actionable terminal transition.
 * New tasks and historical terminal tasks are intentionally ignored.
 */
export function getTaskStatusNotifications(previousStatuses, tasks) {
  const now = new Date().toISOString();
  return tasks
    .filter(task => {
      const previous = previousStatuses.get(task.id);
      return previous !== undefined && previous !== task.status && ALERT_STATUSES.has(task.status);
    })
    .map(task => ({
      key: task.id + ":" + task.status,
      taskId: task.id,
      title: task.title,
      status: task.status,
      summary: (task.result_summary || task.checkpoint_summary || "").trim(),
      createdAt: now,
    }));
}
