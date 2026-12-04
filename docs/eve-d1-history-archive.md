# Eve conversation history archive (D1)

## Purpose

Provide a separate, optional archive for completed Eve chat turns so older context can be searched without changing the existing Cloudflare Durable Object memory service.

This is an isolated Worker and D1 database. It does not add tables, migrations, traffic, or dependencies to the existing `autonomous-dev-memory` Worker.

## Data flow

1. The web chat waits until a turn is idle and no owner interaction is pending.
2. It sends text-only user/assistant messages to the same-origin Next.js route.
3. The route requires a verified owner GitHub session and same-origin POST.
4. The route forwards the bounded request to the archive Worker using a server-only bearer token.
5. The archive Worker validates the request, rejects secret-like text, and appends rows to D1 with `(session_id, message_id)` idempotency.
6. `memory_recall` searches the archive only when a non-empty query is supplied and the archive endpoint is configured. Existing approved-memory recall remains separate and is still returned if either service is unavailable.

## Data and security boundaries

- Stores only text parts of completed `user` and `assistant` messages, capped at 6,000 characters per message.
- Does not store file attachments, images, tool arguments, tool results, system/developer instructions, or raw request payloads.
- Rejects private-key blocks, bearer-token strings, and common API-key/password/secret patterns.
- Owner authentication is enforced by the web route; the archive Worker separately requires its server-side bearer token.
- No browser receives the archive token. The Worker does not enable CORS.
- Writes are append-only and idempotent. There is no delete or update endpoint in this initial version.
- A database trigger caps stored message-content bytes at 350,000,000 bytes (350 MB). At the cap, writes fail closed with HTTP 507; no paid upgrade or automatic billing is triggered.

## Important limitation: archive is not prompt compaction

The archive creates a separate searchable copy of completed conversation text. It does **not** yet remove older messages from the active Eve session or guarantee that the model sends fewer tokens to Groq. The Groq request-size guard remains fail-closed. A separate, measured context-compaction change is still required before claiming that this archive resolves the 8,000-TPM request-size error.

## Provisioning and deployment

This branch intentionally does not create a Cloudflare D1 database, set production secrets, or deploy the Worker.

Before activation, the owner must separately approve:
1. Creating a free-tier D1 database named `autonomous-dev-history-archive`.
2. Applying `migrations/0001_create_conversation_messages.sql`.
3. Setting the archive Worker's `HISTORY_ARCHIVE_API_TOKEN` secret.
4. Deploying the Worker and setting Vercel's server-only `HISTORY_ARCHIVE_API_URL` and `HISTORY_ARCHIVE_API_TOKEN` environment variables.

The Wrangler config currently contains a zero UUID placeholder for `database_id`. It is intentionally not deployable to a real database until the approved database is provisioned and its actual ID is substituted. CI only performs a local dry-run bundle; it does not deploy or create resources.

## Verification plan

- Unit tests cover text limits, secret rejection, allowed roles, strict message shape, and query normalization.
- CI bundles the new Worker with Wrangler dry-run and runs the policy tests.
- No production D1 round-trip is claimed until a separately approved, exact-ID write/read-back succeeds.