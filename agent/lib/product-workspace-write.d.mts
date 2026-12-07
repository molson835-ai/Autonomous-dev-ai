export type ProductWorkspaceWriteInput =
  | { action: "create_branch"; branchName: string; expectedBaseSha: string }
  | { action: "write_file"; branchName: string; path: string; content: string; message: string; expectedHeadSha: string }
  | { action: "open_pull_request"; branchName: string; expectedHeadSha: string; title: string; body?: string };

export function isAuthorizedDigitalProductTask(task: unknown): boolean;
export function runProductWorkspaceWrite(
  input: ProductWorkspaceWriteInput,
  token?: string | null,
  fetchImpl?: typeof fetch,
): Promise<Record<string, unknown>>;

export const ProductWorkspaceWritePolicy: Readonly<{
  repository: string;
  goalId: string;
  scopeId: string;
  branchPrefix: string;
  productPath: string;
  maxFileBytes: number;
  maxResponseBytes: number;
  timeoutMs: number;
  allowedExtensions: string[];
}>;
