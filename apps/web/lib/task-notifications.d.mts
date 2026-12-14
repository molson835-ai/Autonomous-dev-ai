export type TaskNotificationSource = {
  id: string;
  title: string;
  status: string;
  result_summary?: string | null;
  checkpoint_summary?: string | null;
};
export type TaskNotification = {
  key: string;
  taskId: string;
  title: string;
  status: string;
  summary: string;
  createdAt: string;
};
export function getTaskStatusNotifications(
  previousStatuses: Map<string, string>,
  tasks: TaskNotificationSource[],
): TaskNotification[];
