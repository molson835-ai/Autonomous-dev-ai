# Eve session-scoped write permissions

## Goal

Keep Eve's useful state-changing capabilities while preventing an anonymous or explicitly read-only session from using them.

## Enforcement

- The public chat channel remains available through the explicit anonymous fallback.
- The chat channel and owner APIs share one HttpOnly `eve_owner_github` session cookie scoped to the application. The token is independently verified against the configured GitHub OAuth App and immutable `OWNER_GITHUB_ID`; it is never exposed to browser JavaScript or model context.
- The channel also accepts Vercel OIDC for trusted internal service calls. The OIDC helper validates tokens for the current Vercel project.
- Stateful tools are dynamic. They are offered only in Vercel Production, and only to a verified owner, a trusted service principal, or the exact `owner-approved-work-loop` schedule running under Eve's framework app identity (`authenticator: app`, `principalId: eve:app`, `principalType: runtime`). Schedule metadata alone is not authorization. Other schedule definitions and mismatched principals are denied. Preview and local deployments remain read-only even when the caller is authenticated.
- The latest turn's input is checked for an explicit read-only/no-write instruction. That instruction takes precedence over owner, service, and schedule permissions.
- Anonymous chat receives read-only tools. It does not receive memory writes, task mutations, resource-registry intake, tool scaffolding, or artifact creation.
- Owner-only memory decisions remain disabled inside Eve. Owner approvals continue through the separately authenticated Owner Console.

## Stateful tools gated

`memory_record_experience`, `memory_propose`, `task_propose`, `task_claim_next`, `task_heartbeat`, `task_transition`, `discover_resources`, `propose_tool`, and `create_artifact`.

The scheduled work loop retains the task claim/checkpoint and memory/resource capabilities it needs. The existing task store continues to enforce individual owner approval, mission authorization state, task lifecycle, and attempt limits. Dynamic tool visibility is an additional boundary, not a replacement for those checks.

## Owner sign-in

1. Open the single Eve workspace at `/` and sign in once with the configured owner GitHub account.
2. The OAuth callback sets one Secure, HttpOnly, SameSite=Lax `eve_owner_github` cookie scoped to `/`, shared by the chat channel and owner APIs, with a 30-day browser-session lifetime. GitHub token revocation or expiry can still require signing in again.
3. The Eve channel and owner APIs independently verify the same token against the configured OAuth App and immutable owner ID. The token is never exposed to browser JavaScript or model context.
4. Sign-out clears the unified session and all legacy path-scoped cookies.

If owner verification fails or configuration is missing, the request falls through to anonymous access; stateful tools remain unavailable.

## Read-only behavior

The explicit read-only check is performed against the current turn input on every dynamic tool evaluation. Matching requests hide stateful tools even for the owner or scheduled service. This is fail-closed: a phrase that might indicate a no-write request can suppress stateful tools for that turn, but cannot grant additional permissions.

## Verification

Unit tests cover anonymous denial, verified-owner access, trusted service access, exact scheduled-work-loop identity, rejection of arbitrary schedules and mismatched principals, explicit read-only precedence, and structured message input. CI must also run the EVE build, TypeScript typecheck, and full test suite.

## Non-goals

This change does not delete or alter existing production memory/task records, change Worker data, approve tasks, deploy Production, grant customer-contact/publishing/payment/purchasing permissions, or add paid services.
