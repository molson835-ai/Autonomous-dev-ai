# Owner-only Groq connectivity diagnostic

The Production route `/api/owner/groq-diagnostic` performs one bounded, read-only
request to Groq's `GET /openai/v1/models` endpoint.

## Safety and scope

- Requires a currently verified GitHub owner session.
- Rejects cross-origin browser requests and runs only in Vercel Production.
- Fails closed unless the server-side API key exists,
  `GROQ_FREE_TIER_ENABLED=true`, and the owner billing attestation remains
  `GROQ_BILLING_ACCOUNT_ATTACHED=false`.
- Uses only the fixed source-controlled model ID
  `openai/gpt-oss-120b`.
- Does not submit a prompt, run inference, consume model tokens, alter provider
  settings, retry, or attempt a paid provider.
- Sends the API key only in the server-to-server Authorization header. It never
  returns the key, response body, or provider error text.
- Uses a five-second timeout and a best-effort ten-second per-isolate cooldown.
  The cooldown is not globally coordinated and may reset on a cold start.

## Run

While signed in to the owner console in the same browser, open:

`https://autonomous-dev-ai.vercel.app/api/owner/groq-diagnostic`

## Interpret the response

- `available`: Groq accepted the configured key and listed the fixed model.
  This verifies API authentication and model listing, not an inference request.
- `model_not_listed`: the key worked, but the fixed model was not listed.
- `provider_http_error`: inspect the numeric `provider_http_status`; no
  upstream body or credential is returned.
- `provider_timeout` / `provider_network_error`: transport did not complete.
- `provider_disabled`, `free_tier_safety_guard_blocked`, or
  `api_key_missing`: local configuration prevented the request.
- `owner_authentication_required`: sign in again with the owner GitHub account.

A successful model-list check is intentionally not represented as proof that
Groq inference succeeds. If a later inference test is desired, it requires a
separate explicit owner decision because it consumes provider quota.
