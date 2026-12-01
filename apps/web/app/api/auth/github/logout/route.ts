import { NextResponse } from "next/server";
import { appendExpiredCookie, OWNER_SESSION_COOKIE, isSameOriginRequest } from "@/lib/owner-github";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origin not allowed." }, { status: 403 });
  const response = NextResponse.json({ signedOut: true });
  response.cookies.set(OWNER_SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  // Expire legacy cookie names without creating duplicate-name collisions.
  appendExpiredCookie(response, "eve_owner_github", "/");
  appendExpiredCookie(response, "eve_owner_github", "/api/owner");
  appendExpiredCookie(response, "eve_agent_owner", "/eve");
  return response;
}
