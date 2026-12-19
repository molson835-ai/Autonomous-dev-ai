export const REPOSITORY_READONLY_LIMITS: Readonly<{
  maxFilesPerCall: number;
  maxTreeEntries: number;
  maxWorkflowRuns: number;
  maxFileBytes: number;
  maxFileChars: number;
  maxResponseBytes: number;
  timeoutMs: number;
}>;

export interface RepositoryReadOnlyInput {
  action: "metadata" | "tree" | "read_files" | "commit" | "workflow_runs";
  paths?: string[];
  commitSha?: string;
  maxRuns?: number;
}

export function runRepositoryReadOnly(
  input: RepositoryReadOnlyInput,
  fetchImpl?: typeof fetch,
): Promise<Record<string, unknown>>;
