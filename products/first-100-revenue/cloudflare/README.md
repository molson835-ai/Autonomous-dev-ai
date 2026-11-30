# Cloudflare deployment target — first-$100 project

This directory is an isolated Cloudflare Workers + Static Assets target for the first-$100 project. It is deliberately separate from the existing Eve runtime and persistent-memory Worker.

## Current scope

- Serves a minimal prototype landing page.
- Exposes one read-only `GET /api/health` endpoint.
- Returns 404 for all other API paths and unknown non-API paths when deployed without the optional static asset binding.
- Does not connect to task storage, memory, AI providers, payment systems, customer data, email, analytics, or external services.
- Does not accept orders, publish offers, contact customers, or create commitments.
- Enables the Worker’s `workers.dev` hostname so the owner can open and test it directly. Preview URLs remain disabled. The page includes `noindex,nofollow` metadata.

## Local verification

From the repository root:

```sh
node --test tests/first-100-cloudflare-worker.test.mjs
```

## Deployment boundary

This is a deployment target, not a migration of the existing Eve runtime. The Vercel owner console, Vercel-hosted Eve sessions, and Cloudflare Durable Object task store remain unchanged. No payment, customer-contact, publication, or spending capabilities are included.

Future application features should be added here only after their data flow, authentication, and external effects have been reviewed.
