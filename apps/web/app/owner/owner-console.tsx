"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTaskStatusNotifications } from "../../lib/task-notifications.mjs";


type Task = {
  id: string;
  retry_of_task_id: string | null;
  title: string;
  goal: string;
  approved_scope: string;
  scope_id: string;
  goal_id: string | null;
  status: string;
  owner_approved: boolean;
  mission_authorized: boolean;
  attempt_count: number;
  max_attempts: number;
  step_count: number;
  max_steps: number;
  checkpoint_summary?: string | null;
  result_summary?: string | null;
  created_at: string;
};

type TaskNotification = {
  key: string;
  taskId: string;
  title: string;
  status: string;
  summary: string;
  createdAt: string;
};

const TASK_NOTIFICATION_STORAGE_KEY = "eve-owner-task-notifications-v1";
const TASK_STATUS_SNAPSHOT_STORAGE_KEY = "eve-owner-task-status-snapshot-v1";

type Proposal = {
  id: string;
  kind: string;
  content: string;
  source: string;
  confidence: number;
  created_at: string;
};

type Resource = { id: string; resource: Record<string, unknown> | null; trust_state: string; created_at: string; reviewer: string | null; reviewed_at: string | null; review_evidence: string[] };
type ArtifactSummary = { id: string; name: string; filename: string; media_type: string; bytes: number; created_at: string };
type ArtifactDetail = ArtifactSummary & { content: string };
type ProductPackageSummary = {
  id: string;
  product_id: string;
  revision: number;
  schema_version: string;
  status: string;
  created_at: string;
  bytes: number;
  sha256: string;
};
type ProductPackageRecord = {
  package_id: string;
  created_at: string;
  status: string;
  opportunity: {
    niche: string;
    intended_user: string;
    problem_statement: string;
    feasibility_summary: string;
    unknowns: string[];
  };
  evidence: Array<{
    evidence_id: string;
    url: string;
    retrieved_at: string;
    claim: string;
    claim_type: string;
    confidence: string;
    limitations: string[];
  }>;
  product: {
    product_id: string;
    format: string;
    generator_id: string;
    generator_version: string;
    specification: Record<string, unknown>;
    output: {
      filename: string;
      media_type: string;
      sha256: string | null;
      generation_status: string;
    };
  };
  listing_draft: {
    target_marketplace: string;
    title: string;
    description: string;
    tags: string[];
    suggested_price: { amount: string; currency: string; rationale: string; status: string };
    usage_instructions: string[];
    limitations: string[];
  };
  platform_compliance: {
    platform: string;
    checked_at: string | null;
    policy_sources: Array<{ url: string; retrieved_at: string; relevant_rule: string }>;
    checks: Array<{ requirement: string; result: string; evidence: string }>;
    overall: string;
  };
  verification: {
    status: string;
    method: string;
    independent_checker: string;
    checker_version: string;
    checks: Array<{ name: string; result: string; details: string }>;
    limitations: string[];
  };
  cost: {
    recorded_at: string;
    neurons_before: number | null;
    neurons_after: number | null;
    neurons_used: number | null;
    other_free_quota_usage: unknown[];
    paid_cost: string;
    notes: string[];
  };
};
type ProductPackageDetail = {
  package: ProductPackageRecord;
  metadata: {
    id: string;
    product_id: string;
    revision: number;
    schema_version: string;
    created_at: string;
    bytes: number;
    sha256: string;
  };
};
type QueueStatus = { queue_paused: boolean; reason: string | null; running_tasks: number; queued_tasks: number; updated_at: string };
type TavilyCreditStatus = {
  month: string;
  source: string;
  monthly_limit: number;
  used_credits: number;
  reserved_credits: number;
  outstanding_reservations: number;
  oldest_outstanding_reservation_at: string | null;
  remaining_budget: number;
  updated_at: string | null;
};
type QuotaStatus = {
  day: string;
  source: string;
  target_neurons: number;
  protected_reserve_neurons: number;
  observed_neurons: number | null;
  observed_at: string | null;
  local_estimated_neurons: number;
  active_reserved_neurons: number;
  projected_neurons: number;
  remaining_to_target: number;
  circuit_open: boolean;
  model_calls_allowed: boolean;
  updated_at: string | null;
};
type QuotaCall = {
  reservation_id: string;
  day: string;
  settled_at: string;
  model_id: string;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_neurons: number;
  accounting_source: string;
  settlement_reason: string;
};
type QuotaCalls = { day: string; source: string; retention_days: number; count: number; calls: QuotaCall[] };
type MemoryProbe = {
  name: string;
  status: number | null;
  elapsed_ms: number;
  cf_ray: string | null;
  error_code: string | null;
};
type MemoryDiagnostic = {
  checked_at: string;
  environment: string;
  configuration: string;
  host_matches_expected: boolean;
  checks: MemoryProbe[];
};

type RuntimeTool = {
  name: string;
  source: string;
  source_kind: string;
  owner: string;
  has_execute: boolean;
  requires_approval: boolean;
  has_auth: boolean;
};
type RuntimeToolResolver = { slug: string; source: string; source_kind: string; owner: string };
type RuntimeCapabilities = {
  checked_at: string;
  environment: string;
  agent_name: string;
  model_id: string;
  agent_info_version: number | null;
  manifest_scope: string;
  static_tools: RuntimeTool[];
  dynamic_tool_resolvers: RuntimeToolResolver[];
  disabled_definitions: string[];
  shadowed_definitions: string[];
  discovery_errors: number | null;
  discovery_warnings: number | null;
  limitations: string[];
};


async function ownerRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api/owner" + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The owner service returned an unreadable response.");
  }
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload
      ? String((payload as { error: unknown }).error)
      : "Owner request failed (" + response.status + ").";
    throw new Error(message);
  }
  return payload as T;
}

export default function OwnerConsole() {
  const [authenticated, setAuthenticated] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const tasksRef = useRef<Task[]>([]);
  tasksRef.current = tasks;
  const [taskNotifications, setTaskNotifications] = useState<TaskNotification[]>([]);
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [selectedTaskScopes, setSelectedTaskScopes] = useState<Record<string, string>>({});
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactSummary[]>([]);
  const [artifactStoreAvailable, setArtifactStoreAvailable] = useState(true);
  const [productPackages, setProductPackages] = useState<ProductPackageSummary[]>([]);
  const [productPackageStoreAvailable, setProductPackageStoreAvailable] = useState(true);
  const [selectedProductPackage, setSelectedProductPackage] = useState<ProductPackageDetail | null>(null);
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [quotaStatus, setQuotaStatus] = useState<QuotaStatus | null>(null);
  const [quotaCalls, setQuotaCalls] = useState<QuotaCalls | null>(null);
  const [tavilyCreditStatus, setTavilyCreditStatus] = useState<TavilyCreditStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [memoryDiagnostic, setMemoryDiagnostic] = useState<MemoryDiagnostic | null>(null);
  const [runtimeCapabilities, setRuntimeCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState("Verify Eve Runtime Memory and Research");
  const [newTaskGoal, setNewTaskGoal] = useState("Verify live Eve memory recall, enumerate actual runtime tools, and research one evidence-backed zero-cost revenue opportunity. Prepare a controlled memory write/read-back test plan but do not write to Production.");
  const [newTaskScope, setNewTaskScope] = useState("Read-only runtime verification and public research only. Do not write Production memory or proposals, deploy, merge, spend, contact anyone, publish, purchase, or change queue controls. Stop and request separate owner approval before any memory write.");
  const [newTaskType, setNewTaskType] = useState("verification");
  const [newTaskGoalId, setNewTaskGoalId] = useState<string | null>(null);

  function useDigitalProductPipelinePreset() {
    setNewTaskTitle("Research and prepare an owner-ready digital product package");
    setNewTaskGoal("Research one zero-cost digital-product opportunity using available public sources; document source URLs, dates, evidence limits, buyer problem, alternatives, and unknowns. Select a bounded product only when evidence supports it, then build and independently verify an owner-ready draft package in the approved digital-products workspace. Persist the package manifest and make the private owner download available. Stop if required evidence, tools, or free quotas are unavailable; do not invent demand, revenue, costs, or verification.");
    setNewTaskScope("products/digital-products/");
    setNewTaskType("research");
    setNewTaskGoalId("eve-digital-product-pipeline");
    setMessage("Digital Product Pipeline preset loaded. Creating a proposal will not approve or start it. Review the task and separately approve its exact scope before any execution.");
  }

  const load = useCallback(async (): Promise<boolean> => {
    if (!authenticated) return false;
    setBusy("load");
    setMessage("");
    try {
      const [taskData, proposalData, statusData, resourceData, artifactData, packageData, quotaData, quotaCallData, tavilyData] = await Promise.all([
        ownerRequest<{ tasks: Task[] }>("/v1/owner/tasks?limit=30"),
        ownerRequest<{ proposals: Proposal[] }>("/v1/owner/proposals?limit=30"),
        ownerRequest<QueueStatus>("/v1/owner/status"),
        ownerRequest<{ resources: Resource[] }>("/v1/owner/resources?limit=50"),
        ownerRequest<{ artifacts: ArtifactSummary[] }>("/v1/owner/artifacts?limit=20").catch(() => null),
        ownerRequest<{ packages: ProductPackageSummary[] }>("/v1/owner/product-packages?limit=20").catch(() => null),
        ownerRequest<QuotaStatus>("/v1/owner/quota/status").catch(() => null),
        ownerRequest<QuotaCalls>("/v1/owner/quota/calls?limit=50").catch(() => null),
        ownerRequest<TavilyCreditStatus>("/v1/owner/research/credits/status").catch(() => null),
      ]);
      setTasks(taskData.tasks);
      setProposals(proposalData.proposals);
      setResources(resourceData.resources);
      setArtifacts(artifactData?.artifacts ?? []);
      setArtifactStoreAvailable(artifactData !== null);
      setProductPackages(packageData?.packages ?? []);
      setProductPackageStoreAvailable(packageData !== null);
      setQueueStatus(statusData);
      setQuotaStatus(quotaData);
      setQuotaCalls(quotaCallData);
      setTavilyCreditStatus(tavilyData);
      setLoaded(true);
      setMessage("Owner review data loaded. Your GitHub identity is verified server-side.");
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Owner request failed.");
      setLoaded(false);
      return false;
    } finally {
      setBusy(null);
    }
  }, [authenticated]);

  async function perform(id: string, path: string, method: string, body?: unknown) {
    setBusy(id);
    setMessage("");
    try {
      await ownerRequest(path, method, body);
      if (await load()) setMessage("Owner action confirmed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Owner action failed.");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/owner/session", { cache: "no-store" })
      .then(response => response.ok ? response.json() : { authenticated: false })
      .then(session => {
        if (!active) return;
        setAuthenticated(session.authenticated === true);
        const params = new URLSearchParams(window.location.search);
        const authError = params.get("owner_auth_error");
        const authSucceeded = params.get("owner_auth") === "success";
        const messages: Record<string, string> = {
          github_authorization_denied: "GitHub authorization was cancelled or denied. Try again and approve the request.",
          oauth_state_invalid: "Sign-in could not be verified because the OAuth state cookie was missing or did not match. Start sign-in again from this site.",
          oauth_code_missing: "GitHub returned without an authorization code. Start sign-in again.",
          oauth_not_configured: "GitHub sign-in is not configured on the Production deployment.",
          token_exchange_failed: "GitHub rejected the authorization-code exchange. Check the OAuth app callback configuration and credentials.",
          github_token_missing: "GitHub did not return an access token. Start sign-in again.",
          github_identity_unverified: "GitHub returned an identity that the server could not verify.",
          owner_account_mismatch: "You signed in with a GitHub account that is not the configured owner account (molson835-ai).",
          oauth_callback_failed: "The sign-in callback encountered an unexpected error. Check the server's safe owner-OAuth diagnostic log.",
        };
        if (session.authenticated === true) {
          if (authSucceeded) setMessage("Signed in with the owner GitHub account. Server-side session verification succeeded.");
        } else if (authError) {
          setMessage(messages[authError] ?? "GitHub sign-in failed with an unrecognized diagnostic code: " + authError);
        } else {
          setMessage("Sign in with the owner GitHub account to review pending approvals.");
        }
      })
      .catch(() => { if (active) setMessage("Could not verify the owner session."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(TASK_NOTIFICATION_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) setTaskNotifications(parsed.slice(0, 10) as TaskNotification[]);
      }
    } catch {
      // In-app notifications remain available for this session if storage is unavailable.
    }
    setBrowserNotificationPermission(typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported");
  }, []);

  useEffect(() => {
    if (authenticated) void load();
  }, [authenticated, load]);

  useEffect(() => {
    if (!authenticated || !loaded) return;
    let active = true;
    let inFlight = false;
    let previousStatuses = new Map(tasksRef.current.map(task => [task.id, task.status] as const));
    try {
      const savedStatuses = window.localStorage.getItem(TASK_STATUS_SNAPSHOT_STORAGE_KEY);
      if (savedStatuses) {
        const parsed: unknown = JSON.parse(savedStatuses);
        if (Array.isArray(parsed)) {
          const validEntries = parsed.filter((entry: unknown) =>
            Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string"
          );
          if (validEntries.length > 0) previousStatuses = new Map(validEntries as [string, string][]);
        }
      }
    } catch {
      // Fall back to the current task snapshot when browser storage is unavailable.
    }

    const pollTaskStatuses = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await ownerRequest<{ tasks: Task[] }>("/v1/owner/tasks?limit=30");
        if (!active) return;
        const notifications = getTaskStatusNotifications(previousStatuses, data.tasks);
        previousStatuses = new Map(data.tasks.map(task => [task.id, task.status] as const));
        try {
          window.localStorage.setItem(TASK_STATUS_SNAPSHOT_STORAGE_KEY, JSON.stringify([...previousStatuses.entries()]));
        } catch {
          // Task refresh and in-session notification detection remain available without storage.
        }
        tasksRef.current = data.tasks;
        setTasks(data.tasks);

        if (notifications.length > 0) {
          setTaskNotifications(current => {
            const next = [...notifications, ...current.filter(item => !notifications.some(event => event.key === item.key))].slice(0, 10);
            try {
              window.localStorage.setItem(TASK_NOTIFICATION_STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Do not fail task-status refresh when browser storage is unavailable.
            }
            return next;
          });

          for (const event of notifications) {
            const alreadyDeliveredKey = "eve-task-alert:" + event.key;
            let alreadyDelivered = false;
            try {
              alreadyDelivered = window.localStorage.getItem(alreadyDeliveredKey) === "1";
              if (!alreadyDelivered) window.localStorage.setItem(alreadyDeliveredKey, "1");
            } catch {
              // Session-level duplicate suppression is still provided by the status transition baseline.
            }
            if (!alreadyDelivered && document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
              const alert = new Notification("Eve task " + event.status, {
                body: event.title + (event.summary ? "\n" + event.summary : ""),
                tag: event.key,
              });
              alert.onclick = () => window.focus();
            }
          }
        }
      } catch {
        // A transient polling failure must not interrupt Eve or replace the owner's current message.
      } finally {
        inFlight = false;
      }
    };

    void pollTaskStatuses();
    const interval = window.setInterval(() => void pollTaskStatuses(), 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [authenticated, loaded]);

  async function enableBrowserNotifications() {
    if (!("Notification" in window)) {
      setBrowserNotificationPermission("unsupported");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserNotificationPermission(permission);
    } catch {
      setMessage("This browser could not request notification permission.");
    }
  }

  function clearTaskNotifications() {
    setTaskNotifications([]);
    try {
      window.localStorage.removeItem(TASK_NOTIFICATION_STORAGE_KEY);
    } catch {
      // Clearing the in-memory list still works if storage is unavailable.
    }
  }

  async function runApprovedTaskNow() {
    setBusy("run-now");
    setMessage("");
    try {
      const response = await fetch("/api/owner/run-now", {
        method: "POST",
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const errorMessage = payload && typeof payload === "object" && "error" in payload
          ? String((payload as { error: unknown }).error)
          : "Run-now request failed (" + response.status + ").";
        throw new Error(errorMessage);
      }
      const sessionId = payload && typeof payload === "object" && "session_id" in payload
        ? String((payload as { session_id: unknown }).session_id)
        : "accepted";
      await load();
      setMessage("Eve Production session accepted. Task claim and completion are not yet confirmed. Session: " + sessionId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start Eve.");
    } finally {
      setBusy(null);
    }
  }

  async function runMemoryDiagnostic() {
    setBusy("memory-diagnostic");
    setMessage("");
    try {
      const response = await fetch("/api/owner/memory-diagnostic", { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const errorMessage = payload && typeof payload === "object" && "error" in payload
          ? String((payload as { error: unknown }).error)
          : "Memory diagnostic request failed (" + response.status + ").";
        throw new Error(errorMessage);
      }
      setMemoryDiagnostic(payload as MemoryDiagnostic);
      setMessage("Memory endpoint checks completed. Review each HTTP result below.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Memory diagnostic failed.");
    } finally {
      setBusy(null);
    }
  }

  async function runRuntimeCapabilityDiagnostic() {
    setBusy("runtime-capabilities");
    setMessage("");
    try {
      const response = await fetch("/api/owner/runtime-capabilities", { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const reason = payload && typeof payload === "object" && "reason_code" in payload
          ? String((payload as { reason_code: unknown }).reason_code)
          : "Runtime capability inspection failed (" + response.status + ").";
        throw new Error(reason);
      }
      setRuntimeCapabilities(payload as RuntimeCapabilities);
      setMessage("Eve's compiled Production tool definitions were inspected. Session-specific availability remains separate.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Runtime capability inspection failed.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadArtifact(id: string) {
    setBusy("artifact-download");
    setMessage("");
    try {
      const result = await ownerRequest<{ artifact: ArtifactDetail }>("/v1/owner/artifacts/" + encodeURIComponent(id));
      const blob = new Blob([result.artifact.content], { type: result.artifact.media_type });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.artifact.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage("Artifact download started: " + result.artifact.filename);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not download artifact.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteArtifact(id: string, name: string) {
    if (!window.confirm("Permanently delete the stored artifact “" + name + "”? This cannot be undone.")) return;
    await perform(id, "/v1/owner/artifacts/" + encodeURIComponent(id) + "/delete", "POST");
  }

  async function reviewProductPackage(id: string) {
    setBusy("package-review");
    setMessage("");
    try {
      const result = await ownerRequest<ProductPackageDetail>(
        "/v1/owner/product-packages/" + encodeURIComponent(id),
      );
      setSelectedProductPackage(result);
      setMessage("Product package manifest and integrity metadata loaded for owner review.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the product package.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadProductPackage(id: string) {
    setBusy("package-download");
    setMessage("");
    try {
      const response = await fetch("/api/owner/product-packages/" + encodeURIComponent(id) + "/download", {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) {
        let reason = "Product package download failed (" + response.status + ").";
        try {
          const payload: unknown = await response.json();
          if (payload && typeof payload === "object" && "error" in payload) {
            reason = String((payload as { error: unknown }).error);
          }
        } catch { /* Keep the bounded status message. */ }
        throw new Error(reason);
      }
      const blob = await response.blob();
      if (blob.size === 0) throw new Error("The verified product download was empty.");
      const digest = response.headers.get("x-eve-output-sha256");
      if (!digest || !/^[a-f0-9]{64}$/.test(digest)) throw new Error("The owner download did not include a valid SHA-256 header.");
      if (!globalThis.crypto?.subtle) throw new Error("This browser cannot independently verify the downloaded file checksum.");
      const actualDigest = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", await blob.arrayBuffer())))
        .map(byte => byte.toString(16).padStart(2, "0")).join("");
      if (actualDigest !== digest) throw new Error("Downloaded file SHA-256 did not match the verified package. The file was not saved.");
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = disposition.match(/filename="([a-zA-Z0-9._-]+)"/)?.[1] ?? ("product-package-" + id + ".bin");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage("Private owner download started after browser SHA-256 verification: " + filename + " · " + digest);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not download the product package.");
    } finally {
      setBusy(null);
    }
  }

  async function createTaskProposal() {
    setBusy("create-task");
    setMessage("");
    try {
      const result = await ownerRequest<{ task: Task; created: boolean }>("/v1/owner/tasks", "POST", {
        idempotency_key: "owner-console:" + crypto.randomUUID(),
        task_type: newTaskType,
        title: newTaskTitle.trim(),
        goal: newTaskGoal.trim(),
        approved_scope: newTaskScope.trim(),
        ...(newTaskGoalId ? { goal_id: newTaskGoalId } : {}),
      });
      await load();
      setMessage(result.created
        ? "Task proposal created. It remains unapproved and cannot run until you separately approve it."
        : "An existing task proposal with this idempotency key was returned. No duplicate was created.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create the task proposal.");
    } finally {
      setBusy(null);
    }
  }

  async function forgetToken() {
    await fetch("/api/auth/github/logout", { method: "POST" });
    setAuthenticated(false);
    setTasks([]);
    setProposals([]);
    setResources([]);
    setArtifacts([]);
    setArtifactStoreAvailable(true);
    setProductPackages([]);
    setProductPackageStoreAvailable(true);
    setSelectedProductPackage(null);
    setQueueStatus(null);
    setQuotaStatus(null);
    setTavilyCreditStatus(null);
    setLoaded(false);
    setMessage("Signed out of Eve. Owner-only capabilities are no longer available to new requests.");
    setBusy(null);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Owner-only controls</p>
        <h1 className="text-3xl font-semibold tracking-tight">Eve owner workspace</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Review tasks, approvals, memory, product packages, artifacts, and runtime status without leaving this Eve workspace.
          Your owner session is shared with Eve chat and stays in an HttpOnly cookie.
        </p>
      </header>

      <section className="rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{authenticated ? "Signed in with the owner GitHub account" : "Owner authentication required"}</p>
            <p className="mt-1 text-sm text-muted-foreground">Only the GitHub account molson835-ai can access approvals and queue controls. No owner credential is entered into this page.</p>
          </div>
          {authenticated ? (
            <button type="button" onClick={() => void forgetToken()} disabled={busy !== null} className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50">Sign out</button>
          ) : (
            <a href="/api/auth/github" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Sign in with GitHub</a>
          )}
        </div>
        {authenticated && <button type="button" onClick={() => void load()} disabled={busy !== null} className="mt-3 rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50">{busy === "load" ? "Loading…" : "Refresh reviews"}</button>}
        {message && <p role="status" className="mt-3 text-sm text-muted-foreground">{message}</p>}
      </section>

      {authenticated && (
        <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-semibold">Task completion notifications</h2>
              <p className="text-sm text-muted-foreground">Checks task status every 30 seconds while this owner workspace is open. Success, failure, and paused-for-owner-review transitions are saved in this browser.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {browserNotificationPermission === "default" && (
                <button type="button" onClick={() => void enableBrowserNotifications()} className="rounded-lg border px-3 py-2 text-sm font-medium">Enable browser alerts</button>
              )}
              {browserNotificationPermission === "granted" && <span className="self-center text-xs text-muted-foreground">Browser alerts enabled</span>}
              {browserNotificationPermission === "denied" && <span className="self-center text-xs text-muted-foreground">Browser alerts blocked in browser settings</span>}
              {browserNotificationPermission === "unsupported" && <span className="self-center text-xs text-muted-foreground">Browser alerts unavailable</span>}
              {taskNotifications.length > 0 && <button type="button" onClick={clearTaskNotifications} className="rounded-lg border px-3 py-2 text-sm">Clear</button>}
            </div>
          </div>
          {taskNotifications.length === 0 ? (
            <p className="text-sm text-muted-foreground">No new task completion events detected yet.</p>
          ) : (
            <ul className="space-y-2">
              {taskNotifications.map(event => (
                <li key={event.key} className="rounded-lg border p-3">
                  <a href={"#task-" + event.taskId} className="font-medium underline underline-offset-2">{event.title} · {event.status}</a>
                  {event.summary && <p className="mt-1 break-words text-sm text-muted-foreground">{event.summary}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(event.createdAt).toLocaleString()}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">Browser alerts require permission and this page to remain open in the background. They do not work after the browser or page is closed; web push is not included.</p>
        </section>
      )}

      {authenticated && (
        <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
          <div className="space-y-1">
            <h2 className="font-semibold">Persistent memory connection test</h2>
            <p className="text-sm text-muted-foreground">Checks both read-only memory endpoints using the server-side Production/Preview configuration. Memory contents and credentials are never displayed; no tasks or records are changed.</p>
          </div>
          <button type="button" onClick={() => void runMemoryDiagnostic()} disabled={busy !== null} className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50">
            {busy === "memory-diagnostic" ? "Testing memory…" : "Run memory connection test"}
          </button>
          {memoryDiagnostic && (
            <div className="space-y-3" aria-live="polite">
              <p className="text-xs text-muted-foreground">
                Checked {new Date(memoryDiagnostic.checked_at).toLocaleString()} · Environment: {memoryDiagnostic.environment}
              </p>
              <p className="text-sm">
                Configuration: <strong>{memoryDiagnostic.configuration}</strong>
                {memoryDiagnostic.host_matches_expected === true ? " · Expected Worker host confirmed" : memoryDiagnostic.host_matches_expected === false ? " · Worker host mismatch or invalid URL; no credential was sent" : ""}
              </p>
              {memoryDiagnostic.checks.length === 0 && <p className="text-sm text-muted-foreground">No requests were sent. Check the Vercel environment configuration before proceeding.</p>}
              {memoryDiagnostic.checks.map(check => (
                <article key={check.name} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm">{check.name}</strong>
                    <span className="text-sm font-medium">{check.status === null ? (check.error_code ?? "No response") : "HTTP " + check.status + (check.error_code ? " · " + check.error_code : check.status >= 200 && check.status < 300 ? " · OK" : " · HTTP error")}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {check.elapsed_ms} ms{check.cf_ray ? " · Cloudflare trace " + check.cf_ray : ""}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {authenticated && (
        <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
          <div className="space-y-1">
            <h2 className="font-semibold">Production runtime tool inventory</h2>
            <p className="text-sm text-muted-foreground">Reads Eve's authenticated /eve/v1/info inspection endpoint through Vercel OIDC. It reports compiled static tool definitions and dynamic resolvers without exposing instructions, schemas, credentials, or source contents. This is read-only and does not invoke any tool or change state.</p>
          </div>
          <button type="button" onClick={() => void runRuntimeCapabilityDiagnostic()} disabled={busy !== null} className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50">
            {busy === "runtime-capabilities" ? "Inspecting Production…" : "Inspect Production tool inventory"}
          </button>
          {runtimeCapabilities && (
            <div className="space-y-3" aria-live="polite">
              <p className="text-xs text-muted-foreground">
                Checked {new Date(runtimeCapabilities.checked_at).toLocaleString()} · {runtimeCapabilities.environment} · {runtimeCapabilities.agent_name} · {runtimeCapabilities.model_id}
              </p>
              <p className="text-sm font-medium">
                {runtimeCapabilities.static_tools.length} static tool definitions · {runtimeCapabilities.dynamic_tool_resolvers.length} dynamic tool resolvers · agent-info v{runtimeCapabilities.agent_info_version ?? "unknown"}
              </p>
              {runtimeCapabilities.discovery_errors !== null && runtimeCapabilities.discovery_errors > 0 && <p className="text-sm">Discovery errors: {runtimeCapabilities.discovery_errors}</p>}
              {runtimeCapabilities.discovery_warnings !== null && runtimeCapabilities.discovery_warnings > 0 && <p className="text-sm">Discovery warnings: {runtimeCapabilities.discovery_warnings}</p>}
              <div className="space-y-2">
                {runtimeCapabilities.static_tools.map(tool => (
                  <article key={tool.name} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm">{tool.name}</strong>
                      <span className="text-xs text-muted-foreground">{tool.owner} · {tool.source_kind}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{tool.source}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {tool.has_execute ? "Execute handler present" : "No execute handler"} · {tool.requires_approval ? "Approval required" : "No static approval flag"} · {tool.has_auth ? "Auth resolver present" : "No auth resolver"}
                    </p>
                  </article>
                ))}
              </div>
              {runtimeCapabilities.dynamic_tool_resolvers.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">Dynamic tool resolvers</h3>
                  {runtimeCapabilities.dynamic_tool_resolvers.map(item => (
                    <p key={item.slug} className="text-sm">{item.slug} <span className="text-xs text-muted-foreground">· {item.source}</span></p>
                  ))}
                </div>
              )}
              {(runtimeCapabilities.disabled_definitions.length > 0 || runtimeCapabilities.shadowed_definitions.length > 0) && (
                <div className="space-y-1 text-sm">
                  {runtimeCapabilities.disabled_definitions.length > 0 && <p>Disabled: {runtimeCapabilities.disabled_definitions.join(", ")}</p>}
                  {runtimeCapabilities.shadowed_definitions.length > 0 && <p>Shadowed: {runtimeCapabilities.shadowed_definitions.join(", ")}</p>}
                </div>
              )}
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {runtimeCapabilities.limitations.map(item => <li key={item}>{item}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      {loaded && (
        <>
          {quotaStatus && (
            <section className="space-y-2 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Workers AI neuron budget</h2>
                <span className="text-xs font-medium">{quotaStatus.circuit_open ? "Provider circuit open" : quotaStatus.model_calls_allowed ? "Model calls permitted by local ledger" : "Paused by local quota guard"}</span>
              </div>
              <p className="text-sm text-muted-foreground">
                {quotaStatus.local_estimated_neurons.toLocaleString()} locally estimated · {quotaStatus.active_reserved_neurons.toLocaleString()} reserved · {quotaStatus.remaining_to_target.toLocaleString()} remaining to Eve's {quotaStatus.target_neurons.toLocaleString()} target
              </p>
              <p className="text-xs text-muted-foreground">
                Source: local model estimate, not Cloudflare's live account meter. The target leaves a {quotaStatus.protected_reserve_neurons.toLocaleString()}-neuron buffer below the published free allocation; other account usage is not included. UTC day: {quotaStatus.day}.
              </p>
              {quotaStatus.updated_at && <p className="text-xs text-muted-foreground">Last local ledger update: {new Date(quotaStatus.updated_at).toLocaleString()}</p>}
              {quotaStatus.circuit_open && <p className="text-sm">A confirmed provider quota error opened the safety circuit. This cannot be cleared by changing local estimates.</p>}
              <div className="space-y-2 border-t pt-3">
                <h3 className="text-sm font-semibold">Settled model calls · {quotaCalls?.day ?? quotaStatus.day}</h3>
                {quotaCalls ? (
                  <>
                    <p className="text-xs text-muted-foreground">{quotaCalls.count} recorded call(s) · up to {quotaCalls.retention_days} days retained. Per-call estimates are not provider telemetry.</p>
                    {quotaCalls.calls.length > 0 ? (
                      <div className="space-y-2">
                        {quotaCalls.calls.map(call => (
                          <div key={call.reservation_id} className="rounded-lg border p-3 text-xs">
                            <div className="flex flex-wrap justify-between gap-2">
                              <span className="font-medium">{new Date(call.settled_at).toLocaleString()}</span>
                              <span className="font-semibold">{call.estimated_neurons.toLocaleString()} estimated neurons</span>
                            </div>
                            <p className="mt-1 text-muted-foreground">{call.model_id} · input {call.input_tokens?.toLocaleString() ?? "unknown"} / output {call.output_tokens?.toLocaleString() ?? "unknown"} tokens</p>
                            <p className="mt-1 break-words text-muted-foreground">Accounting: {call.accounting_source} · {call.settlement_reason}</p>
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-xs text-muted-foreground">No settled calls recorded for this UTC day.</p>}
                    <p className="text-xs text-muted-foreground">Ledger source: {quotaCalls.source}</p>
                  </>
                ) : <p className="text-xs text-muted-foreground">Quota call history is currently unavailable. Refresh reviews to retry.</p>}
              </div>
            </section>
          )}
          <section className="space-y-2 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Tavily monthly research credits</h2>
              <span className="text-xs font-medium">{tavilyCreditStatus ? tavilyCreditStatus.month : "Status unavailable"}</span>
            </div>
            {tavilyCreditStatus ? (
              <>
                <p className="text-sm text-muted-foreground">
                  {tavilyCreditStatus.used_credits.toLocaleString()} settled · {tavilyCreditStatus.reserved_credits.toLocaleString()} reserved · {tavilyCreditStatus.remaining_budget.toLocaleString()} remaining of {tavilyCreditStatus.monthly_limit.toLocaleString()} Eve-budget credits
                </p>
                <p className="text-sm text-muted-foreground">
                  {tavilyCreditStatus.outstanding_reservations.toLocaleString()} outstanding reservation(s)
                  {tavilyCreditStatus.oldest_outstanding_reservation_at ? " · Oldest: " + new Date(tavilyCreditStatus.oldest_outstanding_reservation_at).toLocaleString() : ""}
                </p>
                {tavilyCreditStatus.updated_at && <p className="text-xs text-muted-foreground">Last settlement update: {new Date(tavilyCreditStatus.updated_at).toLocaleString()}</p>}
                <p className="text-xs text-muted-foreground">Source: Eve's Cloudflare Durable Object ledger ({tavilyCreditStatus.source}). This is not Tavily account-wide usage; manual searches and other API keys/apps are excluded. The 200-credit headroom below the advertised 1,000-credit free allowance is a buffer, not an account-wide provider limit.</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Could not load the owner-only Tavily ledger status. Use Refresh reviews to retry. No search or ledger mutation is performed by this panel.</p>
            )}
          </section>
          {queueStatus && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
              <div className="space-y-1">
                <p className="font-semibold">Background task queue: {queueStatus.queue_paused ? "Paused" : "Active"}</p>
                <p className="text-sm text-muted-foreground">
                  {queueStatus.running_tasks} running · {queueStatus.queued_tasks} queued (owner-approved or approved-goal)
                  {queueStatus.reason ? " · " + queueStatus.reason : ""}
                </p>
                <p className="text-xs text-muted-foreground">Pausing prevents new claims; an already-running invocation may finish its current bounded step.</p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void perform("queue", "/v1/owner/control", "POST", queueStatus.queue_paused ? { action: "resume" } : { action: "pause", reason: "Paused from owner console" })}
                className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50"
              >
                {queueStatus.queue_paused ? "Resume queue" : "Pause queue"}
              </button>
              <button
                type="button"
                disabled={busy !== null || queueStatus.queue_paused || queueStatus.running_tasks !== 0 || queueStatus.queued_tasks < 1}
                onClick={() => void runApprovedTaskNow()}
                className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                {busy === "run-now" ? "Starting Eve…" : "Run next approved task now"}
              </button>
            </section>
          )}
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <div className="space-y-1">
              <h2 className="font-semibold">Propose a new task</h2>
              <p className="text-sm text-muted-foreground">Creates a proposed record only. New tasks are always unapproved, not queued, and cannot run until you review and approve them separately.</p>
              <button type="button" disabled={busy !== null} onClick={useDigitalProductPipelinePreset} className="w-fit rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">Use Digital Product Pipeline preset</button>
              <p className="text-xs text-muted-foreground">Task type: {newTaskType} · Goal: {newTaskGoalId ?? "not assigned"}</p>
            </div>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Task title</span>
              <input value={newTaskTitle} onChange={event => setNewTaskTitle(event.target.value)} maxLength={200} disabled={busy !== null} className="min-h-10 rounded-lg border bg-background px-3 py-2" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Goal</span>
              <textarea value={newTaskGoal} onChange={event => setNewTaskGoal(event.target.value)} maxLength={1000} rows={3} disabled={busy !== null} className="rounded-lg border bg-background px-3 py-2" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Requested scope and safety limits</span>
              <textarea value={newTaskScope} onChange={event => setNewTaskScope(event.target.value)} maxLength={2000} rows={4} disabled={busy !== null} className="rounded-lg border bg-background px-3 py-2" />
            </label>
            <button type="button" disabled={busy !== null || !newTaskTitle.trim() || !newTaskGoal.trim() || !newTaskScope.trim()} onClick={() => void createTaskProposal()} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
              {busy === "create-task" ? "Creating proposal…" : "Create unapproved task proposal"}
            </button>
          </section>
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">Task queue & approvals</h2>
              <span className="text-sm text-muted-foreground">{tasks.length} tasks</span>
            </div>
            {tasks.length === 0 && <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No task records yet.</p>}
            {tasks.map(task => (
              <article id={"task-" + task.id} key={task.id} className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{task.title}</h3>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{task.status}</span>
                </div>
                <p className="text-sm">{task.goal}</p>
                <div className="rounded-lg bg-muted/60 p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Requested scope</p>
                  {task.approved_scope}
                  <p className="mt-2 text-xs text-muted-foreground">Current classification: {task.scope_id || "owner_review_required"}</p>
                </div>
                {task.checkpoint_summary && (
                  <section aria-label="Task checkpoint and recovery diagnostics" className="space-y-2 rounded-lg border border-amber-500/30 bg-muted/40 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {task.checkpoint_summary.startsWith("Automatic safety checkpoint:") ? "Automatic recovery checkpoint · diagnostic evidence" : "Checkpoint"}
                    </p>
                    <p className="break-words text-sm text-muted-foreground">{task.checkpoint_summary}</p>
                  </section>
                )}
                {task.result_summary && <p className="text-sm text-muted-foreground">Result: {task.result_summary}</p>}
                {task.status === "succeeded" && (
                  <p className="rounded-lg border border-amber-500/30 bg-muted/40 p-3 text-sm" role="note">
                    Succeeded records the task run&apos;s terminal state only. It does not certify that the product, package, release checklist, or publication is complete. Review the checkpoint and evidence before treating the deliverable as ready.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">Steps: {task.step_count}/{task.max_steps} · stale retries: {task.attempt_count}/{task.max_attempts} · {task.mission_authorized ? "Blocked: legacy authorization" : task.owner_approved ? "Owner approved" : task.goal_id === "ebay-inventory-audit-development" && task.scope_id === "ebay_inventory_audit_development" ? "Approved goal: eBay inventory-audit development" : task.goal_id === "eve-digital-product-pipeline" && task.scope_id === "eve_digital_product_pipeline" ? "Approved goal: digital-product pipeline" : "Awaiting owner approval"} · ID {task.id}</p>
                <div className="flex flex-wrap gap-2">
                  {task.status === "proposed" && (
                    <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-end">
                      <label className="flex flex-1 flex-col gap-1 text-sm">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Owner-approved task scope</span>
                        <select
                          value={selectedTaskScopes[task.id] ?? "owner_review_required"}
                          onChange={event => setSelectedTaskScopes(current => ({ ...current, [task.id]: event.target.value }))}
                          disabled={busy !== null}
                          className="min-h-10 rounded-lg border bg-background px-3 py-2 text-sm"
                        >
                          <option value="owner_review_required">General owner approval only (no provider scope)</option>
                          <option value="product_development">Product development</option>
                          <option value="testing">Testing</option>
                          <option value="documentation">Documentation</option>
                          <option value="market_research">Market research</option>
                        </select>
                      </label>
                      <button type="button" disabled={busy !== null} onClick={() => void perform(task.id, "/v1/tasks/" + task.id + "/approve", "POST", { scope_id: selectedTaskScopes[task.id] ?? "owner_review_required" })} className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                        Approve with selected scope
                      </button>
                    </div>
                  )}
                  {["queued", "running", "waiting"].includes(task.status) && (
                    <button type="button" disabled={busy !== null} onClick={() => void perform(task.id, "/v1/tasks/" + task.id + "/owner-control", "POST", { action: "pause" })} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
                      Pause
                    </button>
                  )}
                  {task.status === "waiting" && !task.mission_authorized && (task.owner_approved || (task.goal_id === "ebay-inventory-audit-development" && task.scope_id === "ebay_inventory_audit_development")) && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => {
                        if (window.confirm("Move this exact waiting, authorized task back to the queue? Its checkpoint, evidence, and approved scope will be preserved. No other task will be changed.")) {
                          void perform(task.id, "/v1/tasks/" + task.id + "/owner-control", "POST", { action: "resume" });
                        }
                      }}
                      className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                    >
                      {busy === task.id ? "Resuming…" : "Resume this task now"}
                    </button>
                  )}
                  {task.retry_of_task_id && (
                    <p className="w-full text-xs text-muted-foreground">Linked retry of failed task {task.retry_of_task_id}</p>
                  )}
                  {task.status === "failed" &&
                    task.goal_id === "eve-digital-product-pipeline" &&
                    task.scope_id === "eve_digital_product_pipeline" &&
                    !task.mission_authorized &&
                    task.step_count < task.max_steps &&
                    task.attempt_count < task.max_attempts &&
                    task.retry_of_task_id === null &&
                    !tasks.some(candidate => candidate.retry_of_task_id === task.id) && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => {
                        if (window.confirm("Create exactly one linked retry for this failed digital-product task? The original record remains failed. The retry keeps the approved goal and scope, checkpoint, evidence, and existing step/attempt counters; it will be queued immediately. No budget is reset or expanded.")) {
                          void perform(task.id, "/v1/owner/tasks/" + task.id + "/retry", "POST", {});
                        }
                      }}
                      className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                    >
                      {busy === task.id ? "Creating retry…" : "Create linked retry"}
                    </button>
                  )}
                  {task.status === "paused" && (
                    <>
                      <button type="button" disabled={busy !== null} onClick={() => void perform(task.id, "/v1/tasks/" + task.id + "/owner-control", "POST", { action: "resume" })} className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                        Resume
                      </button>
                      <button type="button" disabled={busy !== null} onClick={() => {
                        if (window.confirm("Cancel this paused task? Its history will be preserved, and it cannot be resumed.")) {
                          void perform(task.id, "/v1/tasks/" + task.id + "/owner-control", "POST", { action: "cancel" });
                        }
                      }} className="rounded-lg border border-destructive px-3 py-2 text-sm font-medium text-destructive disabled:opacity-50">
                        Cancel task
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>

          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">Durable artifacts</h2>
              <span className="text-sm text-muted-foreground">{artifacts.length} stored</span>
            </div>
            <p className="text-sm text-muted-foreground">Validated HTML deliverables saved by Eve. Only the verified owner can list, download, or delete them; there are no public artifact links.</p>
            {!artifactStoreAvailable && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">Artifact storage is not available from the Worker yet. Deploy the matching Worker update before using this section. Other Owner Console controls remain available.</p>}
            {artifacts.length === 0 && <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No stored artifacts yet.</p>}
            {artifacts.map(artifact => (
              <article key={artifact.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-semibold">{artifact.name}</h3>
                  <p className="text-xs text-muted-foreground">{artifact.filename} · {artifact.bytes.toLocaleString()} bytes · {new Date(artifact.created_at).toLocaleString()}</p>
                  <p className="break-all text-xs text-muted-foreground">ID {artifact.id}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => void downloadArtifact(artifact.id)} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
                    {busy === "artifact-download" ? "Preparing…" : "Download"}
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => void deleteArtifact(artifact.id, artifact.name)} className="rounded-lg border border-destructive px-3 py-2 text-sm font-medium text-destructive disabled:opacity-50">
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </section>

          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">Product packages</h2>
              <span className="text-sm text-muted-foreground">{productPackages.length} stored</span>
            </div>
            <p className="text-sm text-muted-foreground">Private owner review of Eve-generated product manifests. Registered XLSX and ZIP downloads are regenerated and independently verified against the stored digest; the browser checks the downloaded bytes again before saving. Draft downloads are private previews for you only, not publication approval.</p>
            {!productPackageStoreAvailable && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">Product-package metadata is unavailable from the Worker. No package action was performed; verify the matching Worker deployment before relying on this section.</p>}
            {productPackages.length === 0 && <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No product packages have been saved yet.</p>}
            {productPackages.map(item => (
              <article key={item.id} className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Product {item.product_id}</h3>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{item.status}</span>
                </div>
                <p className="text-xs text-muted-foreground">Revision {item.revision} · {item.bytes.toLocaleString()} manifest bytes · {new Date(item.created_at).toLocaleString()}</p>
                <p className="break-all text-xs text-muted-foreground">Package ID {item.id}</p>
                <p className="break-all text-xs text-muted-foreground">Manifest SHA-256 {item.sha256}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => void reviewProductPackage(item.id)} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
                    {busy === "package-review" ? "Loading…" : "Review details"}
                  </button>
                  <button type="button" disabled={busy !== null || (item.status !== "draft" && item.status !== "ready_for_owner_review")} onClick={() => void downloadProductPackage(item.id)} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
                    {busy === "package-download" ? "Verifying…" : item.status === "draft" ? "Download draft preview" : "Download verified XLSX"}
                  </button>
                </div>
              </article>
            ))}
            {selectedProductPackage && (
              <article className="space-y-4 rounded-xl border bg-card p-4" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">Package review · revision {selectedProductPackage.metadata.revision}</h3>
                    <p className="text-xs text-muted-foreground">Status: {selectedProductPackage.package.status} · Schema: {selectedProductPackage.metadata.schema_version}</p>
                  </div>
                  <button type="button" disabled={busy !== null} onClick={() => setSelectedProductPackage(null)} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">Close details</button>
                </div>
                {selectedProductPackage.package.status === "draft" && <p className="rounded-lg border bg-muted p-3 text-sm">Draft package: the workbook can be privately downloaded for owner inspection, but the package is not marked ready for owner review. Check marketplace selection, policy sources, and compliance results below.</p>}
                {selectedProductPackage.package.status === "blocked" && <p className="rounded-lg border border-destructive p-3 text-sm">This package is blocked. Its workbook cannot be downloaded through this interface.</p>}
                <div className="space-y-2">
                  <h4 className="font-semibold">Opportunity</h4>
                  <p className="text-sm"><strong>Niche:</strong> {selectedProductPackage.package.opportunity.niche}</p>
                  <p className="text-sm"><strong>Intended user:</strong> {selectedProductPackage.package.opportunity.intended_user}</p>
                  <p className="text-sm">{selectedProductPackage.package.opportunity.problem_statement}</p>
                  <p className="text-sm">{selectedProductPackage.package.opportunity.feasibility_summary}</p>
                  {selectedProductPackage.package.opportunity.unknowns.length > 0 && <p className="text-sm"><strong>Unknowns:</strong> {selectedProductPackage.package.opportunity.unknowns.join("; ")}</p>}
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Evidence</h4>
                  {selectedProductPackage.package.evidence.length === 0 && <p className="text-sm text-muted-foreground">No evidence records.</p>}
                  {selectedProductPackage.package.evidence.map(item => (
                    <div key={item.evidence_id} className="rounded-lg border p-3">
                      <p className="text-sm">{item.claim}</p>
                      <p className="text-xs text-muted-foreground">{item.claim_type} · {item.confidence} confidence · {new Date(item.retrieved_at).toLocaleString()}</p>
                      <a className="break-all text-xs underline" href={item.url} target="_blank" rel="noreferrer">{item.url}</a>
                      {item.limitations.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Limitations: {item.limitations.join("; ")}</p>}
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Product output</h4>
                  <p className="text-sm">{selectedProductPackage.package.listing_draft.title}</p>
                  <p className="text-sm text-muted-foreground">{selectedProductPackage.package.product.format.toUpperCase()} · {selectedProductPackage.package.product.generator_id}@{selectedProductPackage.package.product.generator_version} · {selectedProductPackage.package.product.output.generation_status}</p>
                  <p className="break-all text-xs text-muted-foreground">Output SHA-256: {selectedProductPackage.package.product.output.sha256 ?? "Not generated"}</p>
                  <details className="rounded-lg border p-3">
                    <summary className="cursor-pointer text-sm font-medium">Workbook specification</summary>
                    <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(selectedProductPackage.package.product.specification, null, 2)}</pre>
                  </details>
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Listing draft</h4>
                  <p className="text-sm"><strong>Target marketplace:</strong> {selectedProductPackage.package.listing_draft.target_marketplace}</p>
                  <p className="text-sm">{selectedProductPackage.package.listing_draft.description}</p>
                  <p className="text-sm"><strong>Suggested price hypothesis:</strong> {selectedProductPackage.package.listing_draft.suggested_price.amount} {selectedProductPackage.package.listing_draft.suggested_price.currency} ({selectedProductPackage.package.listing_draft.suggested_price.status})</p>
                  <p className="text-xs text-muted-foreground">{selectedProductPackage.package.listing_draft.suggested_price.rationale}</p>
                  <p className="text-sm"><strong>Tags:</strong> {selectedProductPackage.package.listing_draft.tags.join(", ")}</p>
                  <p className="text-sm"><strong>Instructions:</strong> {selectedProductPackage.package.listing_draft.usage_instructions.join(" ")}</p>
                  <p className="text-sm"><strong>Limitations:</strong> {selectedProductPackage.package.listing_draft.limitations.join("; ")}</p>
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Marketplace compliance</h4>
                  <p className="text-sm">Marketplace: {selectedProductPackage.package.platform_compliance.platform} · Result: {selectedProductPackage.package.platform_compliance.overall}</p>
                  {selectedProductPackage.package.platform_compliance.policy_sources.map((source, index) => (
                    <div key={source.url + index} className="text-xs">
                      <a className="break-all underline" href={source.url} target="_blank" rel="noreferrer">{source.url}</a>
                      <p className="text-muted-foreground">{source.relevant_rule} · Retrieved {new Date(source.retrieved_at).toLocaleString()}</p>
                    </div>
                  ))}
                  {selectedProductPackage.package.platform_compliance.checks.map((check, index) => (
                    <div key={check.requirement + index} className="rounded-lg border p-2 text-sm">
                      <p>{check.requirement} · {check.result}</p>
                      <p className="text-xs text-muted-foreground">{check.evidence}</p>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Independent verification</h4>
                  <p className="text-sm">{selectedProductPackage.package.verification.status} · {selectedProductPackage.package.verification.independent_checker}@{selectedProductPackage.package.verification.checker_version}</p>
                  <p className="text-sm">{selectedProductPackage.package.verification.method}</p>
                  {selectedProductPackage.package.verification.checks.map((check, index) => <p key={check.name + index} className="text-sm">{check.name}: {check.result} — {check.details}</p>)}
                  {selectedProductPackage.package.verification.limitations.map((limitation, index) => <p key={limitation + index} className="text-xs text-muted-foreground">Limitation: {limitation}</p>)}
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Cost and integrity</h4>
                  <p className="text-sm">Paid cost recorded: {selectedProductPackage.package.cost.paid_cost}</p>
                  <p className="text-sm">Neurons used: {selectedProductPackage.package.cost.neurons_used === null ? "Unavailable — not measured by the package tool" : selectedProductPackage.package.cost.neurons_used}</p>
                  <p className="text-sm">Other free-quota usage records: {selectedProductPackage.package.cost.other_free_quota_usage.length}</p>
                  {selectedProductPackage.package.cost.notes.map((note, index) => <p key={note + index} className="text-xs text-muted-foreground">{note}</p>)}
                  <p className="break-all text-xs text-muted-foreground">Manifest SHA-256: {selectedProductPackage.metadata.sha256}</p>
                </div>
                <p className="text-xs text-muted-foreground">Owner review only. This page does not approve publication, pricing, customer contact, sales, payments, or fulfillment.</p>
              </article>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">Resource catalog & security review</h2>
              <span className="text-sm text-muted-foreground">{resources.length} resources</span>
            </div>
            <p className="text-sm text-muted-foreground">New entries remain quarantined. Approval records owner evidence only; it does not install, execute, fetch, or grant permissions to a resource.</p>
            {resources.length === 0 && <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No resource candidates have been submitted.</p>}
            {resources.map(item => (
              <article key={item.id} className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{String(item.resource?.name ?? item.id)}</h3>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{item.trust_state}</span>
                </div>
                <p className="text-sm">{String(item.resource?.summary ?? "Metadata unavailable")}</p>
                <p className="break-all text-xs text-muted-foreground">Source: {String(item.resource?.source_url ?? "unknown")}</p>
                <p className="text-xs text-muted-foreground">Type: {String(item.resource?.resource_type ?? "unknown")} · License: {String(item.resource?.license ?? "unknown")} · Cost: {String(item.resource?.cost_model ?? "unknown")}</p>
                <p className="text-xs text-muted-foreground">ID {item.id}</p>
                {item.review_evidence.length > 0 && <p className="text-sm text-muted-foreground">Review evidence: {item.review_evidence.join(" · ")}</p>}
                {(item.trust_state === "quarantined" || item.trust_state === "reviewed") && (
                  <div className="flex flex-wrap gap-2">
                    {(["reviewed", "approve", "reject", "stale"] as const).map(decision => (
                      <button key={decision} type="button" disabled={busy !== null} onClick={() => {
                        const evidence = window.prompt("Enter review evidence for this decision (required):");
                        if (!evidence?.trim()) return;
                        void perform(item.id, "/v1/owner/resources/" + encodeURIComponent(item.id) + "/decision", "POST", { decision, review_evidence: [evidence.trim()] });
                      }} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
                        {decision === "approve" ? "Approve metadata" : decision === "reject" ? "Reject" : decision === "stale" ? "Mark stale" : "Mark reviewed"}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </section>

          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">Memory proposals</h2>
              <span className="text-sm text-muted-foreground">{proposals.length} pending</span>
            </div>
            {proposals.length === 0 && <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No pending memory proposals.</p>}
            {proposals.map(proposal => (
              <article key={proposal.id} className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{proposal.kind}</h3>
                  <span className="text-xs text-muted-foreground">Confidence: {proposal.confidence}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm">{proposal.content}</p>
                <p className="text-sm text-muted-foreground">Source: {proposal.source}</p>
                <p className="text-xs text-muted-foreground">ID {proposal.id}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => void perform(proposal.id, "/v1/proposals/" + proposal.id + "/decision", "POST", { decision: "approve" })} className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                    Approve proposal
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => void perform(proposal.id, "/v1/proposals/" + proposal.id + "/decision", "POST", { decision: "reject" })} className="rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50">
                    Reject proposal
                  </button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
