import { env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const token = "local-vitest-only-token";
const ownerToken = "local-vitest-only-owner-token";
const endpoint = "https://memory-test.invalid";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function request(path: string, init: RequestInit = {}, credential = token) {
  if (credential === ownerToken) {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/applications/local-owner-oauth-app/token")) {
        return Response.json({ app: { client_id: "local-owner-oauth-app" } });
      }
      return Response.json({ id: 12345678, login: "renamed-owner-login" });
    }));
  }
  return exports.default.fetch(new Request(new URL(path, endpoint), {
    ...init,
    headers: {
      authorization: `Bearer ${credential}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
      "cf-connecting-ip": credential === ownerToken ? "203.0.113.1" : "203.0.113.2",
      ...init.headers,
    },
  }));
}

describe("Durable Object task wake-up alarm", () => {
  it("dispatches one authenticated Eve session for the exact due checkpoint operation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-18T12:00:00.000Z"));

    const created = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-ALARM-${crypto.randomUUID()}`,
        task_type: "verification",
        title: "Alarm dispatch integration test",
        goal: "Verify the Durable Object alarm dispatches the exact approved waiting task",
        approved_scope: "Isolated test only; no external side effects",
      }),
    });
    expect(created.status).toBe(201);
    const { task } = await created.json<{ task: { id: string } }>();

    const approved = await request(`/v1/tasks/${task.id}/approve`, {
      method: "POST",
      body: JSON.stringify({ scope_id: "testing" }),
    }, ownerToken);
    expect(approved.status).toBe(200);

    const claimed = await request("/v1/tasks/claim-next", { method: "POST" });
    expect(claimed.status).toBe(200);
    expect((await claimed.json()).task.id).toBe(task.id);

    const dueAt = new Date(Date.now() - 1000).toISOString();
    const checkpoint = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({
        status: "waiting",
        checkpoint_summary: "Alarm dispatch integration checkpoint",
        next_run_at: dueAt,
      }),
    });
    expect(checkpoint.status).toBe(200);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://autonomous-dev-ai.vercel.app/api/internal/task-wakeup");
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${token}`);
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({
        task_id: task.id,
        next_run_at: dueAt,
        operation_id: `eve-task-${task.id}-${Date.parse(dueAt)}`,
      });
      return Response.json({ accepted: true, session_id: "wrun_test" }, { status: 202 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const stub = env.MEMORY.get(env.MEMORY.idFromName("single-owner-memory"));
    const fired = await runDurableObjectAlarm(stub);
    expect(fired).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Simulate Cloudflare retrying an alarm after an ambiguous network failure.
    // The durable attempt ledger must prevent a second Eve session dispatch.
    await runInDurableObject(stub, async (_instance, state) => {
      await state.storage.setAlarm(Date.now() + 1000);
    });
    const retried = await runDurableObjectAlarm(stub);
    expect(retried).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const stillWaiting = await request(`/v1/tasks/${task.id}`);
    expect((await stillWaiting.json<{ task: { status: string; owner_approved: boolean } }>()).task)
      .toMatchObject({ status: "waiting", owner_approved: true });

    const paused = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({ status: "paused", checkpoint_summary: "Test cleanup" }),
    });
    expect(paused.status).toBe(200);
  });

  it("claims and schedules an eBay goal task without individual owner approval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-19T12:00:00.000Z"));
    const created = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-GOAL-ALARM-${crypto.randomUUID()}`,
        task_type: "development",
        title: "Continue eBay inventory-audit development",
        goal: "Improve the eBay inventory audit utility",
        approved_scope: "Modify and test files only under products/ebay-inventory-audit/.",
        goal_id: "ebay-inventory-audit-development",
      }),
    });
    expect(created.status).toBe(201);
    const { task } = await created.json<{ task: { id: string; status: string; owner_approved: boolean; mission_authorized: boolean } }>();
    expect(task).toMatchObject({ status: "queued", owner_approved: false, mission_authorized: false });

    const claimed = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify({
        task_id: task.id,
        goal_id: "ebay-inventory-audit-development",
        scope_id: "ebay_inventory_audit_development",
        project_path: "products/ebay-inventory-audit/",
      }),
    });
    expect(claimed.status).toBe(200);
    expect((await claimed.json<{ task: { id: string; owner_approved: boolean } }>()).task)
      .toMatchObject({ id: task.id, owner_approved: false });

    const heartbeat = await request(`/v1/tasks/${task.id}/heartbeat`, { method: "POST", body: "{}" });
    expect(heartbeat.status).toBe(200);

    const dueAt = new Date(Date.now() - 1000).toISOString();
    const checkpoint = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({ status: "waiting", checkpoint_summary: "Goal-scoped checkpoint", next_run_at: dueAt }),
    });
    expect(checkpoint.status).toBe(200);

    const eligible = await request(
      `/v1/internal/wakeup-status?task_id=${task.id}&next_run_at=${encodeURIComponent(dueAt)}`,
    );
    expect(eligible.status).toBe(200);
    expect(await eligible.json()).toMatchObject({
      eligible: true, queue_paused: false, running_tasks: 0,
      claim_selector: {
        task_id: task.id,
        goal_id: "ebay-inventory-audit-development",
        scope_id: "ebay_inventory_audit_development",
        project_path: "products/ebay-inventory-audit/",
      },
    });
    const scheduledClaim = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify({
        task_id: task.id,
        goal_id: "ebay-inventory-audit-development",
        scope_id: "ebay_inventory_audit_development",
        project_path: "products/ebay-inventory-audit/",
      }),
    });
    expect((await scheduledClaim.json()).task).toMatchObject({ id: task.id, status: "running" });

    const paused = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({ status: "paused", checkpoint_summary: "Test cleanup" }),
    });
    expect(paused.status).toBe(200);
  });


  it("claims, heartbeats, and schedules a digital-product goal task without individual owner approval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-20T12:00:00.000Z"));
    const created = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-DIGITAL-PRODUCT-ALARM-${crypto.randomUUID()}`,
        task_type: "development",
        title: "Build an owner-ready digital product",
        goal: "Build and verify a deterministic owner-ready product",
        approved_scope: "products/digital-products/",
        goal_id: "eve-digital-product-pipeline",
      }),
    });
    expect(created.status).toBe(201);
    const { task } = await created.json<{ task: { id: string; status: string; owner_approved: boolean; mission_authorized: boolean } }>();
    expect(task).toMatchObject({ status: "queued", owner_approved: false, mission_authorized: false });

    const claimed = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify({
        task_id: task.id,
        goal_id: "eve-digital-product-pipeline",
        scope_id: "eve_digital_product_pipeline",
        project_path: "products/digital-products/",
      }),
    });
    expect(claimed.status).toBe(200);
    expect((await claimed.json<{ task: { id: string; owner_approved: boolean } }>()).task)
      .toMatchObject({ id: task.id, owner_approved: false });

    const heartbeat = await request(`/v1/tasks/${task.id}/heartbeat`, { method: "POST", body: "{}" });
    expect(heartbeat.status).toBe(200);

    const dueAt = new Date(Date.now() - 1000).toISOString();
    const checkpoint = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({ status: "waiting", checkpoint_summary: "Digital-product goal-scoped checkpoint", next_run_at: dueAt }),
    });
    expect(checkpoint.status).toBe(200);

    const eligible = await request(
      `/v1/internal/wakeup-status?task_id=${task.id}&next_run_at=${encodeURIComponent(dueAt)}`,
    );
    expect(eligible.status).toBe(200);

    const stub = env.MEMORY.get(env.MEMORY.idFromName("single-owner-memory"));
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://autonomous-dev-ai.vercel.app/api/internal/task-wakeup");
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${token}`);
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({
        task_id: task.id,
        next_run_at: dueAt,
        operation_id: `eve-task-${task.id}-${Date.parse(dueAt)}`,
      });
      return Response.json({ accepted: true, session_id: "wrun_digital_product_test" }, { status: 202 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const fired = await runDurableObjectAlarm(stub);
    expect(fired).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(await eligible.json()).toMatchObject({
      eligible: true, queue_paused: false, running_tasks: 0,
      claim_selector: {
        task_id: task.id,
        goal_id: "eve-digital-product-pipeline",
        scope_id: "eve_digital_product_pipeline",
        project_path: "products/digital-products/",
      },
    });

    const paused = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({ status: "paused", checkpoint_summary: "Test cleanup" }),
    });
    expect(paused.status).toBe(200);
  });

  it("immediately wakes a queued task after owner resume", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-21T12:00:00.000Z"));
    const created = await request("/v1/tasks", { method: "POST", body: JSON.stringify({
      idempotency_key: "TASK-OWNER-RESUME-ALARM-" + crypto.randomUUID(),
      task_type: "verification", title: "Owner resume alarm integration test",
      goal: "Verify owner resume schedules an immediate queued-task wake-up",
      approved_scope: "Isolated test only; no external side effects",
    }) });
    expect(created.status).toBe(201);
    const { task } = await created.json();
    const approved = await request("/v1/tasks/" + task.id + "/approve", {
      method: "POST", body: JSON.stringify({ scope_id: "testing" }),
    }, ownerToken);
    expect(approved.status).toBe(200);
    const claimed = await request("/v1/tasks/claim-next", { method: "POST" });
    expect((await claimed.json()).task.id).toBe(task.id);
    const paused = await request("/v1/tasks/" + task.id + "/owner-control", {
      method: "POST", body: JSON.stringify({ action: "pause" }),
    }, ownerToken);
    expect(paused.status).toBe(200);
    const resumed = await request("/v1/tasks/" + task.id + "/owner-control", {
      method: "POST", body: JSON.stringify({ action: "resume" }),
    }, ownerToken);
    expect(resumed.status).toBe(200);
    const resumedTask = (await resumed.json()).task;
    expect(resumedTask).toMatchObject({ id: task.id, status: "queued", owner_approved: true });
    expect(Date.parse(resumedTask.next_run_at)).toBe(Date.now());
    const eligible = await request("/v1/internal/wakeup-status?task_id=" + task.id + "&next_run_at=" + encodeURIComponent(resumedTask.next_run_at));
    expect(await eligible.json()).toMatchObject({
      eligible: true, queue_paused: false, running_tasks: 0,
      claim_selector: { task_id: task.id },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://autonomous-dev-ai.vercel.app/api/internal/task-wakeup");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + token);
      expect(JSON.parse(String(init?.body))).toEqual({
        task_id: task.id, next_run_at: resumedTask.next_run_at,
        operation_id: "eve-task-" + task.id + "-" + Date.parse(resumedTask.next_run_at),
      });
      return Response.json({ accepted: true, session_id: "wrun_owner_resume_test" }, { status: 202 });
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.advanceTimersByTime(2000);
    const stub = env.MEMORY.get(env.MEMORY.idFromName("single-owner-memory"));
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const stillQueued = await request("/v1/tasks/" + task.id);
    expect((await stillQueued.json()).task).toMatchObject({ status: "queued", next_run_at: resumedTask.next_run_at });
  });


  it("holds a dependent task until every prerequisite succeeds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-23T12:00:00.000Z"));
    const selector = {
      goal_id: "eve-digital-product-pipeline",
      scope_id: "eve_digital_product_pipeline",
      project_path: "products/digital-products/",
    };
    const create = async (title: string, dependsOn?: string[]) => {
      const response = await request("/v1/tasks", {
        method: "POST",
        body: JSON.stringify({
          idempotency_key: `TASK-DEPENDENCY-${crypto.randomUUID()}`,
          task_type: "development",
          title,
          goal: "Verify prerequisite-aware task execution",
          approved_scope: "products/digital-products/",
          goal_id: "eve-digital-product-pipeline",
          ...(dependsOn ? { depends_on_task_ids: dependsOn } : {}),
        }),
      });
      expect(response.status).toBe(201);
      return (await response.json<{ task: { id: string; depends_on_task_ids: string[] } }>()).task;
    };

    const prerequisite = await create("Prerequisite task");
    const dependent = await create("Dependent task", [prerequisite.id]);
    expect(dependent.depends_on_task_ids).toEqual([prerequisite.id]);

    const blocked = await request("/v1/tasks/claim-next", {
      method: "POST", body: JSON.stringify({ task_id: dependent.id, ...selector }),
    });
    expect(blocked.status).toBe(200);
    expect((await blocked.json()).task).toBeNull();
    const blockedTask = await request(`/v1/tasks/${dependent.id}`);
    const blockedTaskRecord = (await blockedTask.json<{ task: { next_run_at: string } }>()).task;
    const wakeupEligibility = await request(
      `/v1/internal/wakeup-status?task_id=${dependent.id}&next_run_at=${encodeURIComponent(blockedTaskRecord.next_run_at)}`,
    );
    expect(await wakeupEligibility.json()).toMatchObject({ eligible: false });

    const claimedParent = await request("/v1/tasks/claim-next", {
      method: "POST", body: JSON.stringify({ task_id: prerequisite.id, ...selector }),
    });
    expect((await claimedParent.json<{ task: { id: string } }>()).task.id).toBe(prerequisite.id);

    const completedParent = await request(`/v1/tasks/${prerequisite.id}/transition`, {
      method: "POST",
      body: JSON.stringify({
        status: "succeeded",
        result_summary: "Prerequisite completed.",
        evidence_refs: ["test-fixture:prerequisite-complete"],
      }),
    });
    expect(completedParent.status).toBe(200);

    const claimedChild = await request("/v1/tasks/claim-next", {
      method: "POST", body: JSON.stringify({ task_id: dependent.id, ...selector }),
    });
    expect((await claimedChild.json<{ task: { id: string; status: string } }>()).task)
      .toMatchObject({ id: dependent.id, status: "running" });
  });

  it("rejects dependencies outside the same approved goal", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-24T12:00:00.000Z"));
    const parentResponse = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-DEPENDENCY-OTHER-${crypto.randomUUID()}`,
        task_type: "development",
        title: "Other goal prerequisite",
        goal: "Create an eBay scoped task",
        approved_scope: "Modify and test files only under products/ebay-inventory-audit/.",
        goal_id: "ebay-inventory-audit-development",
      }),
    });
    expect(parentResponse.status).toBe(201);
    const { task: parent } = await parentResponse.json<{ task: { id: string } }>();
    const child = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-DEPENDENCY-CROSS-GOAL-${crypto.randomUUID()}`,
        task_type: "development",
        title: "Cross-goal dependent task",
        goal: "Must reject cross-goal dependency",
        approved_scope: "products/digital-products/",
        goal_id: "eve-digital-product-pipeline",
        depends_on_task_ids: [parent.id],
      }),
    });
    expect(child.status).toBe(409);
    expect(await child.json()).toMatchObject({ reason_code: "task_dependency_scope_mismatch" });
  });

});

  it("recovers an interrupted goal task in a fresh claim while preserving its completed-step journal", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2042-07-25T12:00:00.000Z"));

    const created = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-CLOSED-SESSION-RECOVERY-${crypto.randomUUID()}`,
        task_type: "development",
        title: "Closed-session recovery integration test",
        goal: "Prove a fresh worker resumes from the durable completed-step journal",
        approved_scope: "products/digital-products/",
        goal_id: "eve-digital-product-pipeline",
      }),
    });
    expect(created.status).toBe(201);
    const { task } = await created.json<{ task: { id: string; status: string } }>();
    expect(task.status).toBe("queued");

    const selector = {
      task_id: task.id,
      goal_id: "eve-digital-product-pipeline",
      scope_id: "eve_digital_product_pipeline",
      project_path: "products/digital-products/",
    };
    const firstClaim = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify(selector),
    });
    expect(firstClaim.status).toBe(200);
    expect((await firstClaim.json<{ task: { id: string; status: string } }>()).task)
      .toMatchObject({ id: task.id, status: "running" });

    const firstStep = {
      step_key: "inspect-inputs",
      idempotency_key: crypto.randomUUID(),
      summary: "Inspected the task inputs and recorded the verified starting point.",
      evidence_refs: ["test-fixture:verified-inputs"],
    };
    const recorded = await request(`/v1/tasks/${task.id}/steps`, {
      method: "POST",
      body: JSON.stringify(firstStep),
    });
    expect(recorded.status).toBe(201);
    expect(await recorded.json()).toMatchObject({ stored: true, duplicate: false, completed_steps: 1 });

    // Model a session ending after its durable checkpoint, before task closeout.
    const dueAt = new Date(Date.now() - 1000).toISOString();
    const interrupted = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({
        status: "waiting",
        checkpoint_summary: "Session interrupted after the first durable step.",
        next_run_at: dueAt,
      }),
    });
    expect(interrupted.status).toBe(200);
    expect((await interrupted.json<{ task: { status: string } }>()).task.status).toBe("waiting");

    // A new worker/session claims the exact same approved task.
    const freshClaim = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify(selector),
    });
    expect(freshClaim.status).toBe(200);
    expect((await freshClaim.json<{ task: { id: string; status: string; step_count: number } }>()).task)
      .toMatchObject({ id: task.id, status: "running", step_count: 2 });

    const journalResponse = await request(`/v1/tasks/${task.id}/steps`);
    expect(journalResponse.status).toBe(200);
    const journal = await journalResponse.json<{
      task_id: string;
      completed_steps: number;
      steps: Array<{ step_key: string; summary: string; evidence_refs: string[] }>;
    }>();
    expect(journal).toMatchObject({
      task_id: task.id,
      completed_steps: 1,
      steps: [{
        step_key: "inspect-inputs",
        summary: firstStep.summary,
        evidence_refs: firstStep.evidence_refs,
      }],
    });

    // If the previous request's response was lost, retrying its exact
    // idempotency tuple must return the existing journal row, not duplicate it.
    const duplicateRetry = await request(`/v1/tasks/${task.id}/steps`, {
      method: "POST",
      body: JSON.stringify(firstStep),
    });
    expect(duplicateRetry.status).toBe(200);
    expect(await duplicateRetry.json()).toMatchObject({ stored: true, duplicate: true, completed_steps: 1 });

    const secondStep = await request(`/v1/tasks/${task.id}/steps`, {
      method: "POST",
      body: JSON.stringify({
        step_key: "verify-output",
        idempotency_key: crypto.randomUUID(),
        summary: "Verified the resumed output and completed the remaining work.",
        evidence_refs: ["test-fixture:verified-output"],
      }),
    });
    expect(secondStep.status).toBe(201);
    expect(await secondStep.json()).toMatchObject({ stored: true, duplicate: false, completed_steps: 2 });

    const closeout = await request(`/v1/tasks/${task.id}/transition`, {
      method: "POST",
      body: JSON.stringify({
        status: "succeeded",
        result_summary: "Fresh-session recovery preserved prior work and completed the remaining step.",
        evidence_refs: ["test-fixture:verified-inputs", "test-fixture:verified-output"],
      }),
    });
    expect(closeout.status).toBe(200);
    expect((await closeout.json<{ task: { status: string; result_summary: string } }>()).task)
      .toMatchObject({
        status: "succeeded",
        result_summary: "Fresh-session recovery preserved prior work and completed the remaining step.",
      });

    const finalJournal = await request(`/v1/tasks/${task.id}/steps`);
    expect(await finalJournal.json()).toMatchObject({
      completed_steps: 2,
      steps: [
        { step_key: "inspect-inputs" },
        { step_key: "verify-output" },
      ],
    });
  });



it("preserves the completed-step journal across owner pause, resume, and reclaim", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2042-07-26T12:00:00.000Z"));

  const created = await request("/v1/tasks", {
    method: "POST",
    body: JSON.stringify({
      idempotency_key: `TASK-OWNER-PAUSE-RESUME-JOURNAL-${crypto.randomUUID()}`,
      task_type: "development",
      title: "Owner pause and resume journal integration test",
      goal: "Verify owner-controlled pause and resume preserve completed work",
      approved_scope: "products/digital-products/",
      goal_id: "eve-digital-product-pipeline",
    }),
  });
  expect(created.status).toBe(201);
  const { task } = await created.json<{ task: { id: string; status: string } }>();
  expect(task.status).toBe("queued");

  const selector = {
    task_id: task.id,
    goal_id: "eve-digital-product-pipeline",
    scope_id: "eve_digital_product_pipeline",
    project_path: "products/digital-products/",
  };
  const firstClaim = await request("/v1/tasks/claim-next", {
    method: "POST",
    body: JSON.stringify(selector),
  });
  expect(firstClaim.status).toBe(200);
  expect((await firstClaim.json<{ task: { id: string; status: string } }>()).task)
    .toMatchObject({ id: task.id, status: "running" });

  const completedStep = {
    step_key: "inspect-product-scope",
    idempotency_key: crypto.randomUUID(),
    summary: "Inspected the approved product scope and recorded the verified findings.",
    evidence_refs: ["test-fixture:approved-scope-inspected"],
  };
  const recorded = await request(`/v1/tasks/${task.id}/steps`, {
    method: "POST",
    body: JSON.stringify(completedStep),
  });
  expect(recorded.status).toBe(201);
  expect(await recorded.json()).toMatchObject({
    stored: true, duplicate: false, completed_steps: 1,
  });

  const paused = await request(`/v1/tasks/${task.id}/owner-control`, {
    method: "POST",
    body: JSON.stringify({ action: "pause" }),
  }, ownerToken);
  expect(paused.status).toBe(200);
  expect((await paused.json<{ task: { status: string } }>()).task.status).toBe("paused");

  const blockedClaim = await request("/v1/tasks/claim-next", {
    method: "POST",
    body: JSON.stringify(selector),
  });
  expect(blockedClaim.status).toBe(200);
  expect(await blockedClaim.json()).toMatchObject({ task: null });

  const resumed = await request(`/v1/tasks/${task.id}/owner-control`, {
    method: "POST",
    body: JSON.stringify({ action: "resume" }),
  }, ownerToken);
  expect(resumed.status).toBe(200);
  expect((await resumed.json<{ task: { id: string; status: string; owner_approved: boolean } }>()).task)
    .toMatchObject({ id: task.id, status: "queued", owner_approved: true });

  const reclaimed = await request("/v1/tasks/claim-next", {
    method: "POST",
    body: JSON.stringify(selector),
  });
  expect(reclaimed.status).toBe(200);
  expect((await reclaimed.json<{ task: { id: string; status: string } }>()).task)
    .toMatchObject({ id: task.id, status: "running" });

  const journalResponse = await request(`/v1/tasks/${task.id}/steps`);
  expect(journalResponse.status).toBe(200);
  expect(await journalResponse.json()).toMatchObject({
    task_id: task.id,
    completed_steps: 1,
    steps: [{
      step_key: completedStep.step_key,
      summary: completedStep.summary,
      evidence_refs: completedStep.evidence_refs,
    }],
  });

  const duplicateRetry = await request(`/v1/tasks/${task.id}/steps`, {
    method: "POST",
    body: JSON.stringify(completedStep),
  });
  expect(duplicateRetry.status).toBe(200);
  expect(await duplicateRetry.json()).toMatchObject({
    stored: true, duplicate: true, completed_steps: 1,
  });
});
