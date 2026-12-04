import { NextResponse } from "next/server";
import { getVerifiedOwnerLogin, isSameOriginRequest } from "@/lib/owner-github";

export const runtime = "nodejs";

const MAX_BODY_CHARS = 48_000;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origin not allowed." }, { status: 403 });
  const login = await getVerifiedOwnerLogin();
  if (!login) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });

  const baseUrl = process.env.HISTORY_ARCHIVE_API_URL;
  const token = process.env.HISTORY_ARCHIVE_API_TOKEN;
  if (!baseUrl || !token) return NextResponse.json({ status: "not_configured" }, { status: 503 });

  let endpoint: URL;
  try {
    endpoint = new URL("/v1/archive/messages", baseUrl);
    if (endpoint.protocol !== "https:") return NextResponse.json({ error: "Archive requires HTTPS." }, { status: 503 });
  } catch {
    return NextResponse.json({ error: "Archive configuration is invalid." }, { status: 503 });
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) return NextResponse.json({ error: "Archive request too large." }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid archive request." }, { status: 400 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).some((key) => !["session_id", "messages"].includes(key)) ||
      typeof value.session_id !== "string" || !/^[A-Za-z0-9._:-]{1,160}$/.test(value.session_id) ||
      !Array.isArray(value.messages) || value.messages.length < 1 || value.messages.length > 12) {
    return NextResponse.json({ error: "Invalid archive request." }, { status: 400 });
  }

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    const payload = await upstream.text();
    return new Response(payload, {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json", "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "History archive is temporarily unavailable." }, { status: 502 });
  }
}
