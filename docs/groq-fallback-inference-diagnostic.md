# Owner-only Groq fallback inference diagnostic

The Production route `/api/owner/groq-fallback-diagnostic` exercises the shared
fallback runner and performs exactly one small Groq inference request.

## What it verifies

- Requires a verified GitHub owner session and Production environment.
- Fails closed unless `GROQ_FREE_TIER_ENABLED=true`,
  `GROQ_BILLING_ACCOUNT_ATTACHED=false`, and the server-side key exists.
- Simulates a local-neuron-budget reservation error and a Gemini 429 in memory.
  It does not contact Cloudflare or Gemini and does not consume their quota.
- Passes through the same `reserveOrRunWithGeminiFallback` helper used by the
  production model middleware.
- Sends one fixed synthetic prompt to the fixed Groq model
  `openai/gpt-oss-120b`, with an eight-token output ceiling. No user prompt,
  conversation, tool data, or memory is sent.
- Returns only the path status, a sanitized failure category when inference
  fails (timeout, network failure, provider HTTP rejection, quota/rate limit,
  invalid response, or unknown), numeric provider HTTP status when available,
  and token counts on success. It never returns generated text, credentials,
  raw exception messages, or upstream error bodies.
- Has an eight-second request timeout and a best-effort 60-second per-isolate
  cooldown. This is not a globally coordinated rate limiter.

## Run

While signed in to the owner console in the same browser, open:

`https://autonomous-dev-ai.vercel.app/api/owner/groq-fallback-diagnostic`

A successful result is labeled
`synthetic_local_budget_to_gemini_429_to_groq`. This demonstrates that the
shared fallback helper selects Groq after an eligible simulated Gemini quota
failure and that Groq completes a real inference. It does **not** prove a
naturally occurring Cloudflare/Gemini production failure has triggered this
path in a normal Eve conversation.
