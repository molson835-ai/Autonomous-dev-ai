import { getVercelOidcToken } from "@vercel/oidc";
import { NextResponse } from "next/server";
import { OWNER_APPROVED_MANUAL_RUN_PROMPT } from "../../../../../../agent/prompts/owner-approved-manual-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEMORY_API = "https://autonomous-dev-memory.molson835.workers.dev";
const MAX_BODY_BYTES = 2_000;

type ScheduledTaskClaimSelector = {
  task_id: string;
  goal_id?: "ebay-inventory-audit-development" | "eve-digital-product-pipeline";
  scope_id?: "ebay_inventory_audit_development" | "eve_digital_product_pipeline";
  project_path?: "products/ebay-inventory-audit/" | "products/digital-products/";
};

function isScheduledTaskClaimSelector(value: unknown): value is ScheduledTaskClaimSelector {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const selector = value as Record<string, unknown>;
  if (typeof selector.task_id !== "string" || !/^[0-9a-f-]{36}$/i.test(selector.task_id)) return false;
  const keys = Object.keys(selector).sort().join(",");
  if (keys === "task_id") return true;
  if (keys !== "goal_id,project_path,scope_id,task_id") return false;
  return selector.goal_id === "ebay-inventory-audit-development" &&
      selector.scope_id === "ebay_inventory_audit_development" &&
      selector.project_path === "products/ebay-inventory-audit/" ||
    selector.goal_id === "eve-digital-product-pipeline" &&
      selector.scope_id === "eve_digital_product_pipeline" &&
      selector.project_path === "products/digital-products/";
}

function constantTimeEqual(left: string, right: string): boolean {
  if (!left || left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "production") {
    return NextResponse.json({ error: "Automatic task wake-up is available only in Production." }, { status: 409 });
  }

  const configuredToken = process.env.MEMORY_API_TOKEN ?? "";
  const authorization = request.headers.get("authorization") ?? "";
  const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!constantTimeEqual(suppliedToken, configuredToken)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Request body too large." }, { status: 413 });

  let body: unknown;
  try { body = JSON.parse(raw); } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid wake-up request." }, { status: 400 });
  }
  const value = body as Record<string, unknown>;
  if (Object.keys(value).some(key => !["task_id", "next_run_at", "operation_id"].includes(key)) ||
      typeof value.task_id !== "string" || !/^[0-9a-f-]{36}$/i.test(value.task_id) ||
      typeof value.next_run_at !== "string" || !Number.isFinite(Date.parse(value.next_run_at)) ||
      typeof value.operation_id !== "string" ||
      value.operation_id !== `eve-task-${value.task_id}-${Date.parse(value.next_run_at)}`) {
    return NextResponse.json({ error: "Invalid wake-up request fields." }, { status: 400 });
  }

  try {
    const statusUrl = new URL("/v1/internal/wakeup-status", MEMORY_API);
    statusUrl.searchParams.set("task_id", value.task_id);
    statusUrl.searchParams.set("next_run_at", value.next_run_at);
    const statusResponse = await fetch(statusUrl, {
      headers: { authorization: "Bearer " + configuredToken, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(7_000),
    });
    if (!statusResponse.ok) {
      return NextResponse.json({ error: "Could not verify the due task. No Eve session was started." }, { status: 502 });
    }
    const status = await statusResponse.json() as { eligible?: boolean; claim_selector?: unknown };
    if (status.eligible !== true) {
      return NextResponse.json({ accepted: false, skipped: true, reason: "The task is no longer due or the queue is not eligible." }, { status: 200 });
    }
    if (!isScheduledTaskClaimSelector(status.claim_selector)) {
      return NextResponse.json({ error: "The due task did not provide a valid exact claim selector. No Eve session was started." }, { status: 502 });
    }

    // Bind this internal session to the exact task that caused the alarm. The
    // deferred tool resolver turns this trusted marker into a literal schema.
    const scheduledMessage = OWNER_APPROVED_MANUAL_RUN_PROMPT +
      "\\n\\nSCHEDULED_TASK_CLAIM_SELECTOR: " + JSON.stringify(status.claim_selector) +
      "\\nPass every selector field exactly as provided. Do not omit task_id.";
    // Vercel injects a short-lived OIDC identity into this Production Function.
    // Eve independently validates that identity through its vercelOidc channel.
    const oidcToken = await getVercelOidcToken();
    const eveResponse = await fetch(new URL("/eve/v1/session", request.url), {
      method: "POST",
      headers: {
        authorization: "Bearer " + oidcToken,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        message: scheduledMessage,
        operationId: value.operation_id,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    const payload: unknown = await eveResponse.json().catch(() => null);
    if (!eveResponse.ok || !payload || typeof payload !== "object" ||
        !("sessionId" in payload) || typeof payload.sessionId !== "string") {
      return NextResponse.json({ error: "Eve did not confirm session acceptance." }, { status: 502 });
    }

    return NextResponse.json({
      accepted: true,
      session_id: payload.sessionId,
      operation_id: value.operation_id,
      message: "Eve accepted an internally authenticated, idempotent Production session. Task claim and completion remain unconfirmed.",
    }, { status: 202, headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The internal wake-up failed. The Durable Object alarm may retry using the same idempotency key." }, { status: 502 });
  }
}
