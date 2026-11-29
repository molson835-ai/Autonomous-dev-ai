export interface GithubRepositoryPreflight {
  credential: string;
  authentication: string;
  githubLogin: string | null;
  repository: string;
  repositoryAccess: string;
  writePermission: string;
  probesPerformed: string[];
  status: string;
}
export function probeGithubRepositoryAccess(input?: {
  token?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<GithubRepositoryPreflight>;
