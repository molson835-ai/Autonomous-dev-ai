# Cloudflare deployment target — first-$100 project

This directory is an isolated Cloudflare Workers + Static Assets target for the first-$100 project. It is deliberately separate from the existing Eve runtime and persistent-memory Worker.

## Current scope

- Serves a static private-development placeholder through the Workers Static Assets binding.
- Exposes one read-only `GET /api/health` endpoint.
- Returns 404 for all other API paths.
- Does not connect to task storage, memory, AI providers, payment systems, customer data, email, analytics, or external services.
- Does not accept orders, publish offers, contact customers, or create commitments.
- Wrangler configuration disables the default `workers.dev` hostname and preview URLs. No custom route or domain is configured.

## Local verification

From the repository root:

```sh
node --test tests/first-100-cloudflare-worker.test.mjs
```

Wrangler deployment is intentionally not part of this PR. No Worker has been created or deployed by this change.

## Deployment gates

Before any deployment or public exposure:

1. Owner reviews and approves the exact PR and intended deployment.
2. Verify the Cloudflare account's current Workers Free quotas and commercial-use terms.
3. Confirm the intended custom hostname, DNS ownership, and TLS configuration.
4. Review security headers, abuse controls, privacy/data handling, and any required rate limiting.
5. Add only the minimum necessary bindings and secrets; never copy Vercel owner OAuth credentials or the Eve Memory API token into this customer-facing Worker.
6. Confirm there are no payment, customer-contact, publication, or spending capabilities unless separately approved.
7. Deploy only after a separate explicit owner approval, then verify the deployed commit and endpoint.

## Design boundary

This is a deployment target, not a migration of the existing Eve runtime. The Vercel owner console, Vercel-hosted Eve sessions, and Cloudflare Durable Object task store remain unchanged. Future application features should be added here only after their data flow, authentication, and external effects have been reviewed.
