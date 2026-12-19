## Owner authentication configuration

The owner console verifies the immutable numeric GitHub user ID, not a reusable login name. The memory Worker additionally verifies that a supplied OAuth access token belongs to the configured GitHub OAuth App before accepting it for owner-only routes. See [owner authentication setup](docs/owner-authentication.md) for required Vercel and Cloudflare configuration. Missing or mismatched configuration fails closed.

# Autonomous Dev AI

## Eve's current product-pipeline scope

Eve's current purpose is to research evidence-backed opportunities, build and independently verify small deterministic digital products, and deliver ready-to-review downloadable packages to the owner. The owner handles review, publishing, customer contact, sales, payments, and fulfillment. XLSX tools are the first new product format, followed by verified PDF puzzles/printables; existing HTML tools remain supported. See [Eve product-pipeline scope](docs/eve-product-pipeline-scope.md) for boundaries and delivery requirements. This specification does not itself grant runtime permissions; actual capabilities must be verified.

An Android-first autonomous development and digital-product agent built around evidence-first research, bounded execution, deterministic product generation, independent verification, and owner-reviewed delivery.

## Current milestone: complete the product-delivery workflow

- [x] Establish the Eve-based TypeScript project foundation and Android-first chat.
- [x] Configure Cloudflare Workers AI as the model provider.
- [x] Add bounded public-source retrieval and keyless GDELT discovery; discovery leads require independent verification.
- [x] Add persistent-memory and owner-review foundations; live recall/write behavior remains a separately verified runtime capability.
- [x] Add a transparent opportunity evaluator; its scores are heuristics, not demand or revenue forecasts.
- [x] Add validated standalone HTML and CSV artifact creation with owner-only storage and download.
- [x] Add the strict `eve.product-package/v1` schema validator and bounded Durable Object metadata storage with owner API routes.
- [x] Add the deterministic `xlsx-inventory-checker@1.0.0` generator and independent workbook verifier.
- [x] Add an owner-authenticated XLSX regeneration/download route that checks the stored package digest.
- [ ] Add the Eve-facing product-package create/read-back tool.
- [ ] Add Owner Console product-package list/detail review UI.
- [ ] Verify the complete agent-to-Worker-to-owner workflow using synthetic data.
- [ ] Add deterministic PDF generation and independent PDF content/answer-key verification.

A checked source implementation or passing unit test is not proof of live Production/Worker deployment or a complete end-to-end workflow. See the [current capability matrix](docs/phase-0-4-product-pipeline-capability-matrix.md) for the evidence level of each stage.

## Architecture

- Runtime: [Eve](https://github.com/vercel/eve), an open-source framework for durable agents, tools, and approvals.
- Language: TypeScript.
- Web interface: official Eve Web Chat scaffold using Next.js and React, located in `apps/web/`.
- Sessions: Eve client wiring with URL-addressed session routes under `/s/` and `/s/[sessionId]/`.
- Model provider: Cloudflare Workers AI direct API using `@cf/zai-org/glm-4.7-flash`.
- Research tools: `agent/tools/repository_readonly.ts` provides bounded, unauthenticated read-only access to this public repository, including recent GitHub Actions status for the default branch (inspection only; no workflow triggers or mutations); `agent/tools/research_sources.ts` retrieves supplied approved documentation URLs; `agent/tools/search_news.ts` discovers limited recent news leads via the free GDELT DOC 2.0 API. Treat search results as leads and independently verify claims. Resource discovery is separately scoped and must not be treated as a product-creation or installation capability.
- Research implementation: `agent/research/sources.ts`.
- Technical-documentation host allowlist: `developer.mozilla.org`, `tc39.es`, `owasp.org`, `developers.cloudflare.com`, and `vercel.com`.
- Public-research host allowlist: exact hostnames for SBA, BLS, Census, FTC, SCORE, Shopify, Square, Stripe, QuickBooks, Reddit, Hacker News, G2, Capterra, and Trustpilot (including only the explicitly listed `www` variants). These are separate from the technical-documentation allowlist; neither list permits arbitrary subdomains or wildcard matches.
- Source retrieval: HTTPS GET only; URLs must have no embedded credentials or explicit port; every redirect is revalidated against the same exact-host allowlist, with at most three redirects; maximum five unique URLs per call; 8-second request timeout; 1,000,000-byte response cap; HTML, XHTML, and plain-text content only; 8,000-character excerpt cap. The excerpt is selected using topic-term relevance, with source order used to break ties. GDELT discovery uses one fixed HTTPS endpoint, bounded queries/results, an 8-second timeout, a 256 KB streaming response cap, and no automatic retries.
- Evidence handling: fetched text is untrusted reference material. The agent must cite final URLs, distinguish facts from inference, and surface uncertainty.
- Knowledge: proposed records live under `agent/knowledge/proposed/`; nothing is automatically trusted or promoted.
- Persistent memory: `memory/worker/` contains an authenticated Cloudflare Worker backed by a single-owner SQLite Durable Object; `agent/tools/memory_*.ts` exposes recall, experience recording, proposal review, and explicit approval/rejection.
- Session permissions: anonymous chat is read-only; verified owner, trusted Production service, and scheduled sessions receive only the stateful tools appropriate to that session. An explicit read-only request always suppresses writes. See [session-scoped write permissions](docs/eve-session-write-permissions.md).
- Memory is retrieval-based learning, not model-weight fine-tuning. It requires a separately configured Cloudflare Worker URL and shared secret; see `docs/persistent-memory-setup.md`.
- Costs: no paid APIs or new paid services are introduced. Existing Cloudflare Workers AI usage remains subject to the configured free-tier allowance; pause if the free quota is exhausted.

## Development commands

Install dependencies:

```bash
npm install
```

Run the web interface:

```bash
npm run dev:web
```

Build and verify:

```bash
npm run build
npm run typecheck
node --test tests/*.test.mjs tests/research/*.test.mjs
```

The repository CI runs the Eve build, TypeScript type-check, and Node test suite. A passing build or test suite does not prove live source retrieval or live model behavior; those require a separate runtime test.

## Opportunity evaluation limitations

- The score is a transparent heuristic, not a forecast or guarantee of revenue.
- Confidence is separate from score and depends on evidence strength and reference count; sources still require independent verification.
- Only zero-cost candidates can receive the `small_test` label. Any direct outreach, customer contact, publishing, payment acceptance, spending, or ordering requires explicit owner approval and must pass the financial-safety controls.
- The evaluator does not autonomously rewrite its rubric. Outcomes should be recorded as experiences and rubric changes proposed for review.

## Capability benchmarking limitations

- The reporter summarizes supplied results; it does not execute benchmarks.
- Passes must be supported by repeatable external assertions or identified human reviews, never agent confidence.
- Scores describe only the submitted test set and cannot establish general intelligence or superiority to frontier models.
- Baselines and version metadata should be retained to make changes reproducible.

## Research limitations

- GDELT provides limited news discovery, not comprehensive web search. The documentation retrieval tool still requires direct URLs supplied by the agent or user. GDELT results must be independently verified at the publisher.
- Only the exact approved hostnames are allowed. Redirects to any other host are rejected.
- Page content is extracted as text; the tool does not execute scripts, download linked assets, or parse arbitrary binary formats.
- Retrieval success is not factual verification. Claims still require source evaluation and, where possible, independent corroboration.
- Knowledge updates remain proposals until independently reviewed and explicitly approved.

## Financial and safety boundaries

**The user's personal funds and personal credit are permanently off limits.**

- EVE must earn and collect revenue before asking to spend; before revenue, use genuinely free resources only.
- EVE may independently research, build, test, and prepare marketing drafts. Direct customer contact, outreach, offer publication, selling, payment acceptance, purchases, and financial-account access require explicit owner approval.
- No personal cards, bank accounts, credit, subscriptions, borrowing, or indirect spending.
- No paid APIs or services, metered usage, or paid fallback before cleared EVE revenue and explicit owner approval for the exact expense.
- After revenue, EVE must reserve for refunds, taxes, fees, and liabilities, then request approval before every expense using only available cleared business revenue.
- Never treat projected revenue, unpaid invoices, pending balances, or restricted customer funds as spendable.
- If provider billing or free-tier limits cannot be verified, pause rather than risk a charge.
- Research retrieval tools are read-only. Separate owner-scoped development tools and registered artifact/product generators have narrowly bounded capabilities; none grants shell access, protected-branch merge, Production/Worker deployment, purchasing, financial-account access, or payment handling.

See [EVE's earn-before-spend policy](docs/eve-earn-before-spend-policy.md) for the complete operating rules and approval requirements. Documentation is not proof of technical enforcement; paid-action controls still require implementation and runtime verification.

## License

MIT. See [LICENSE](LICENSE).


## Standalone artifact creation

Eve supports one standalone HTML artifact per `create_artifact` call. The tool displays a sandboxed preview and persists validated artifacts in the existing authenticated Durable Object store for agent read-back and owner-only download from the Owner Console. Creation requires a stable UUID idempotency key so identical retries do not create duplicate rows; stored CSP-injected HTML is SHA-256 hashed and verified on detail reads. Limits are 64 KiB original HTML per artifact, 20 stored artifacts, and 1 MiB aggregate content. External scripts/assets are prohibited. This is not a general filesystem, shell, image-generation, repository-write, or deployment capability. See `docs/artifact-creation.md` and `docs/phase-4h-durable-artifact-storage.md`.


## Keyless resource discovery

The proposed `discover_resources` tool uses public GitHub, Hugging Face, and npm search endpoints without API keys. It is bounded to three results per catalog, one request per catalog, six-second timeouts, and no retries. It stores metadata only in the existing owner-review quarantine. It does not download, install, execute, approve, or enable anything. Public visibility does not establish a resource's license, commercial rights, or free-tier terms.
