import { NextRequest, NextResponse } from "next/server";
import { isConfiguredOwnerId, OWNER_OAUTH_STATE_COOKIE, OWNER_SESSION_COOKIE } from "@/lib/owner-github";

export const runtime = "nodejs";

type AuthFailure =
  | "github_authorization_denied"
  | "oauth_state_invalid"
  | "oauth_code_missing"
  | "oauth_not_configured"
  | "token_exchange_failed"
  | "github_token_missing"
  | "github_identity_unverified"
  | "owner_account_mismatch"
  | "oauth_callback_failed";

function clearStateCookie(response: NextResponse) {
  response.cookies.set(OWNER_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/github/callback",
    maxAge: 0,
  });
  return response;
}

function redirectWithFailure(request: NextRequest, reason: AuthFailure) {
  // Log only an allowlisted reason. Never log OAuth codes, tokens, or profile data.
  console.warn("[owner-oauth] sign-in failed", { reason });
  const destination = new URL("/", request.url);
  destination.searchParams.set("owner_auth_error", reason);
  return clearStateCookie(NextResponse.redirect(destination));
}

export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get("state");
  const savedState = request.cookies.get(OWNER_OAUTH_STATE_COOKIE)?.value;
  const code = request.nextUrl.searchParams.get("code");
  const oauthError = request.nextUrl.searchParams.get("error");

  if (oauthError) return redirectWithFailure(request, "github_authorization_denied");
  if (!state || !savedState || state !== savedState) return redirectWithFailure(request, "oauth_state_invalid");
  if (!code) return redirectWithFailure(request, "oauth_code_missing");

  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) return redirectWithFailure(request, "oauth_not_configured");

  try {
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code }),
      cache: "no-store",
    });
    if (!tokenResponse.ok) return redirectWithFailure(request, "token_exchange_failed");

    const tokenData: unknown = await tokenResponse.json();
    if (!tokenData || typeof tokenData !== "object" || !("access_token" in tokenData) || typeof tokenData.access_token !== "string" || !tokenData.access_token) {
      return redirectWithFailure(request, "github_token_missing");
    }

    const accessToken = tokenData.access_token;
    const userResponse = await fetch("https://api.github.com/user", {
      headers: {
        authorization: "Bearer " + accessToken,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "EVE-owner-console",
      },
      cache: "no-store",
    });
    if (!userResponse.ok) return redirectWithFailure(request, "github_identity_unverified");

    const user: unknown = await userResponse.json();
    if (!user || typeof user !== "object" || !("login" in user) || typeof user.login !== "string" || !("id" in user) || typeof user.id !== "number") {
      return redirectWithFailure(request, "github_identity_unverified");
    }
    if (!isConfiguredOwnerId(user.id)) return redirectWithFailure(request, "owner_account_mismatch");

    const destination = new URL("/", request.url);
    destination.searchParams.set("owner_auth", "success");
    const response = NextResponse.redirect(destination);
    response.cookies.set(OWNER_SESSION_COOKIE, accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    // One HttpOnly owner session is shared by the chat channel and owner APIs.
    // Clear the old path-scoped cookies during migration.
    response.cookies.set("eve_owner_github", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/owner", maxAge: 0 });
    response.cookies.set("eve_agent_owner", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/eve", maxAge: 0 });
    return clearStateCookie(response);
  } catch {
    return redirectWithFailure(request, "oauth_callback_failed");
  }
}
