# Cloudflare deployment target — first-$100 project

This directory is an isolated Cloudflare Workers target for the first-$100 project. It is deliberately separate from the existing Eve runtime and persistent-memory Worker.

## Current scope

- Serves the **Listing & Stock Check** local-first inventory reconciliation tool at `/inventory-audit/`.
- Compares an active-listings CSV with a physical-inventory CSV in the browser.
- Flags missing stock records, unlisted inventory, quantity mismatches, blank or malformed identifiers/quantities, and duplicate SKUs.
- Serves the browser reconciliation module and two synthetic sample CSVs from the same Worker.
- Files selected by a visitor are read locally in their browser; the Worker receives only ordinary page and static-asset requests, never the selected CSV contents.
- Exposes one read-only `GET /api/health` endpoint.
- Rejects non-GET application requests and unknown API paths.
- Does not connect to task storage, memory, AI providers, payment systems, customer data, email, analytics, or external services.
- Does not accept orders, publish offers, contact customers, or create commitments.
- Enables the Worker’s `workers.dev` hostname; preview URLs remain disabled. The app is marked `noindex,nofollow`.

## Canonical product and bundled assets

The canonical app remains in `products/ebay-inventory-audit/`. The generated `src/site-assets.mjs` bundle is served by the Worker because this direct-upload deployment does not use the Wrangler Static Assets upload pipeline. The test suite verifies byte-for-byte parity between the canonical HTML, reconciliation module, sample CSVs, and the deployed bundle.

## Local verification

From the repository root:

```sh
node --test tests/first-100-cloudflare-worker.test.mjs tests/seller-inventory-audit.test.mjs tests/inventory-reconciliation-edge-cases.test.mjs
```

## Deployment boundary

This is a standalone product surface, not a migration of the existing Eve runtime. The Vercel owner console, Vercel-hosted Eve sessions, and Cloudflare Durable Object task store remain unchanged. No payment, customer-contact, publication, or spending capabilities are included.

The tool is advisory and has not yet been validated against real customer exports or paying users. Marketplace export headers can change; users must review flags before changing listings or inventory.
