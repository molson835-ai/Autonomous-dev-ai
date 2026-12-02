# Phase 0.4 — product pipeline capability matrix

Status snapshot: 2026-12-02. This document records repository evidence and the owner-session baseline supplied on this date. A source definition or passing diagnostic is not proof that a tool is callable in every live Eve session.

| Pipeline stage | Status | Evidence and limits |
|---|---|---|
| Research | Partial | `agent/tools/research_revenue_opportunity.ts` and `agent/tools/research_opportunity_evidence.ts` provide bounded discovery and supplied-URL retrieval; `docs/phase-4g-integrated-opportunity-research.md` describes their limits. The owner-session test retrieved usable content from MDN, OWASP, Cloudflare Developers, and Vercel (HTTP 200); the tested TC39 `/proposals/` URL returned 404. This verifies that particular session's retrieval behavior, not comprehensive market research, host-wide availability, demand, or independent corroboration. |
| Plan | Partial | `agent/research/opportunity-evaluator.ts` implements deterministic heuristic triage with caller-supplied signals and deliberately low confidence. `agent/tools/plan_task_skills.ts` is planning-only and reports readiness as false. Neither proves an end-to-end autonomous product-selection workflow. |
| Build | Partial | `agent/tools/create_artifact.ts` and `docs/artifact-creation.md` support validated standalone HTML. `agent/tools/create_csv_artifact.ts` supports bounded CSV data artifacts. XLSX generation and PDF puzzle/printable generation are not implemented or evidenced. |
| Package | Missing | No verified package schema currently binds niche, dated evidence, product file, listing-copy draft, platform-compliance checklist, independent verification report, and Neurons cost log into one validated product package. Existing HTML/CSV artifacts are individual files, not complete product packages. |
| Deliver | Partial | `docs/phase-4h-durable-artifact-storage.md` documents owner-authenticated artifact listing and downloads for supported HTML artifacts; CSV tool code also persists CSV artifacts. No verified multi-file package download (such as ZIP) or XLSX/PDF owner download path exists. |

## Baseline observations

- The memory diagnostic read endpoints returned HTTP 200 in the owner workspace, but the supplied Eve-session recall returned zero memories and zero experiences. This proves neither a successful Eve memory write nor a write/read-back cycle.
- The supplied Eve-session report says the experience-recording tool was unavailable in that session, so no baseline experience record was saved or recalled.
- Eve had not yet been supplied with the December 2 Research Engine to Product Pipeline transition plan as its new operating instructions. Its empty recall therefore must not be interpreted as evidence that it rejected or forgot the transition.
- The current research retriever has two distinct allowlists in `agent/research/sources.ts`: technical documentation hosts and public business-research hosts. A test of the five technical documentation URLs does not live-test the public business-research allowlist.
- Existing README descriptions and runtime inventory documents contain historical snapshots. Their deployment statements must be rechecked before being treated as current Production evidence.

## Next implementation steps

Follow the owner's December 2 transition plan in order: align scope and documentation; reconcile mission prompts with the new owner-builds/publishes boundary; update research-host policy and tests; design and validate the product-package schema; then implement XLSX before PDF. Each step remains a separate reviewable pull request. No merge, Production/Worker deployment, external contact, publication, payment handling, spending, or paid service is authorized by this matrix.
