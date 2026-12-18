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

async function createGoalTask(goalId: "ebay-inventory-audit-development" | "eve-digital-product-pipeline") {
  const ebay = goalId === "ebay-inventory-audit-development";
  const created = await request("/v1/tasks", {
    method: "POST",
    body: JSON.stringify({
      idempotency_key: `TASK-CLAIM-ISOLATION-${crypto.randomUUID()}`,
      task_type: "development",
      title: ebay ? "Isolated eBay claim selector fixture" : "Isolated digital-product claim selector fixture",
      goal: "CI-only task claim isolation fixture; no external side effects",
      // Use the canonical registered paths; digital-product scope requires an exact match.
      approved_scope: ebay
        ? "products/ebay-inventory-audit/"
        : "products/digital-products/",
      goal_id: goalId,
    }),
  });
  expect(created.status).toBe(201);
  const payload = await created.json<{ task: { id: string; status: string; scope_id: string } }>();
  expect(payload.task.status).toBe("queued");
  return payload.task;
}

async function pauseTask(taskId: string) {
  const response = await request(`/v1/tasks/${taskId}/owner-control`, {
    method: "POST",
    body: JSON.stringify({ action: "pause" }),
  }, ownerToken);
  expect(response.status).toBe(200);
  expect((await response.json<{ task: { status: string } }>()).task.status).toBe("paused");
}

describe("task claim isolation", () => {
  it("keeps protected approved-goal tasks out of an unscoped claim", async () => {
    // Insert the protected task first so the unscoped selector must filter it,
    // rather than merely winning by queue order.
    const protectedTask = await createGoalTask("eve-digital-product-pipeline");

    const generalCreated = await request("/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        idempotency_key: `TASK-CLAIM-ISOLATION-GENERAL-${crypto.randomUUID()}`,
        task_type: "verification",
        title: "Isolated general-task claim fixture",
        goal: "CI-only general task claim fixture; no external side effects",
        approved_scope: "Isolated test only; no external side effects",
      }),
    });
    expect(generalCreated.status).toBe(201);
    const { task: generalTask } = await generalCreated.json<{ task: { id: string } }>();

    const approved = await request(`/v1/tasks/${generalTask.id}/approve`, {
      method: "POST",
      body: JSON.stringify({ scope_id: "testing" }),
    }, ownerToken);
    expect(approved.status).toBe(200);

    const claimed = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: "{}",
    });
    expect(claimed.status).toBe(200);
    expect((await claimed.json<{ task: { id: string; goal_id: string | null } }>()).task)
      .toMatchObject({ id: generalTask.id, goal_id: null });

    const protectedAfter = await request(`/v1/tasks/${protectedTask.id}`);
    expect((await protectedAfter.json<{ task: { status: string } }>()).task.status).toBe("queued");

    await pauseTask(generalTask.id);
    await pauseTask(protectedTask.id);
  });

  it("allows a direct manual claim only from the exact approved goal tuple", async () => {
    const ebayTask = await createGoalTask("ebay-inventory-audit-development");
    const digitalTask = await createGoalTask("eve-digital-product-pipeline");

    // This is the manual goal-scoped path: exact server-owned tuple, without
    // the task_id binding that is reserved for scheduled wake-ups.
    const claimed = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify({
        goal_id: "ebay-inventory-audit-development",
        scope_id: "ebay_inventory_audit_development",
        project_path: "products/ebay-inventory-audit/",
      }),
    });
    expect(claimed.status).toBe(200);
    expect((await claimed.json<{ task: { id: string; goal_id: string; scope_id: string } }>()).task)
      .toMatchObject({
        id: ebayTask.id,
        goal_id: "ebay-inventory-audit-development",
        scope_id: "ebay_inventory_audit_development",
      });

    const otherGoalAfter = await request(`/v1/tasks/${digitalTask.id}`);
    expect((await otherGoalAfter.json<{ task: { status: string } }>()).task.status).toBe("queued");

    await pauseTask(ebayTask.id);
    await pauseTask(digitalTask.id);
  });

  it("never claims an owner-paused task through manual or scheduled selectors", async () => {
    const pausedTask = await createGoalTask("eve-digital-product-pipeline");
    await pauseTask(pausedTask.id);

    const goalSelector = {
      goal_id: "eve-digital-product-pipeline",
      scope_id: "eve_digital_product_pipeline",
      project_path: "products/digital-products/",
    };
    const manualClaim = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify(goalSelector),
    });
    expect(manualClaim.status).toBe(200);
    expect((await manualClaim.json<{ task: unknown }>()).task).toBeNull();

    const scheduledClaim = await request("/v1/tasks/claim-next", {
      method: "POST",
      body: JSON.stringify({ ...goalSelector, task_id: pausedTask.id }),
    });
    expect(scheduledClaim.status).toBe(200);
    expect((await scheduledClaim.json<{ task: unknown }>()).task).toBeNull();

    const unchanged = await request(`/v1/tasks/${pausedTask.id}`);
    expect((await unchanged.json<{ task: { status: string } }>()).task.status).toBe("paused");
  });

});
