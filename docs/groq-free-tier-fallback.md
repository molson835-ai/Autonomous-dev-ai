# Optional Groq free-tier fallback

## Provider order and activation

Cloudflare Workers AI remains the primary provider. The existing Gemini fallback
remains second and is eligible only after the exact local
`local_neuron_budget_reached` reservation reason. Groq is an optional third
provider and is called at most once after Gemini returns a recognized quota,
rate-limit, or transient provider failure.

Groq does not bypass Cloudflare's shared quota circuit, stale telemetry,
unknown reservation failures, or Cloudflare's actual daily quota-exhaustion
response. Those conditions remain fail-closed. Provider order is not a way to
evade Cloudflare account limits.

## Fixed Groq configuration

- API: `https://api.groq.com/openai/v1`
- Model allowlist: `openai/gpt-oss-120b`
- The model ID is fixed in source; tasks and environment variables cannot
  override it.
- No Groq search, batch, fine-tuning, file, or other optional endpoints.
- No automatic retry, model escalation, or provider loops.
- A Groq HTTP 429 opens a 24-hour in-process circuit; transient failures open a
  5-minute in-process circuit. This circuit is isolate-local and may reset on
  cold start, so it is a protective best-effort guard, not durable quota
  accounting. Groq's organization-level rate limits remain authoritative.
- Groq's free-plan limits are model- and organization-specific and can change.
  The official rate-limit page currently lists `openai/gpt-oss-120b` at
  30 RPM, 1,000 RPD, 8,000 TPM and 200,000 TPD as the Free-plan base values.
  Check the live organization Limits page before enabling.

## Explicit opt-in and no-billing boundary

Groq remains disabled unless all are true:
- `GROQ_API_KEY` is present as a server-side secret.
- `GROQ_FREE_TIER_ENABLED=true`.
- `GROQ_BILLING_ACCOUNT_ATTACHED=false` is an owner attestation.

The flag is not proof of Groq account tier. Before enabling, the owner must
verify the Groq console shows the Free plan and no payment method or Developer
tier. Never upgrade, add a payment method, configure spend limits, or enable
paid usage. If any doubt exists, leave the provider disabled. No credentials
are requested in chat or committed to source.

## Data handling

Groq states inference inputs/outputs are not retained by default, but may be
temporarily logged for reliability or abuse investigations for up to 30 days
unless Zero Data Retention is enabled. Usage metadata is retained. Do not send
credentials, secrets, personal financial information, or sensitive personal
data to any model provider.

## Scope and verification

This change only adds an opt-in provider adapter and a one-step fallback
boundary. It does not add credentials, enable the provider, change account
billing, deploy, or modify owner authorization, memory decisions, external
actions, or task permissions. Production activation requires a separate owner
action after review and free-plan verification.

Official references:
- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/billing-faqs
- https://console.groq.com/docs/your-data
- https://console.groq.com/docs/model/openai/gpt-oss-120b
