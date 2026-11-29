# Evaluation Measurement Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add reproducible, versioned evaluation run records and an aggregate-only evaluator boundary to Eve's existing capability benchmark system.

**Architecture:** Keep the current `buildBenchmarkReport` summarizer. Add a validated run envelope containing schema version and experiment metadata, plus a separate evaluator response validator that accepts aggregate counts only and rejects case-level leakage.

**Tech Stack:** Existing TypeScript modules and Node.js `node:test`; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-evaluation-measurement-foundation-design.md`

## Global Constraints
- No hidden test cases, private test storage, evaluator credentials, network access, benchmark execution, or model calls.
- No agent runtime, tool registration, prompt, memory, Worker, or permission changes.
- No production deployment, merge, or Cloudflare deployment.
- No dependencies; use existing TypeScript and `node:test` conventions.

## Review Focus
- Missing/invalid model, prompt, code revision, or test-set version must reject the run.
- Non-timezone timestamps and incompatible schema/test-set versions must not be compared.
- Aggregate evaluator output must reject hidden case IDs, text, ordering, traces, and unknown fields.
- Empty or contradictory aggregate counts must fail closed.
- Existing report behavior and calculator/research tests must remain unchanged.

---

### Task 1: Add versioned evaluation-run envelope

**Files:**
- Create: `agent/evaluation/evaluation-run.ts`
- Test: `tests/research/evaluation-run.test.mjs`
- Modify: `agent/evaluation/capability-benchmark.ts` only if a shared type is needed; prefer no modification.

**Interfaces:**
- `EVALUATION_RUN_SCHEMA_VERSION = 1`.
- `EvaluationRunMetadata`: `provider`, `model`, `promptVersion`, `codeRevision`, `testSetVersion` (bounded non-empty strings).
- `EvaluationRun`: `schemaVersion`, `runId`, `recordedAt`, `metadata`, and `snapshot` (`BenchmarkSnapshot`).
- `validateEvaluationRun(run): EvaluationRun` validates schema version, timezone-aware timestamp, metadata bounds, snapshot validity via `buildBenchmarkReport`, and matching run IDs/timestamps.
- `compareEvaluationRuns(current, baseline)` validates both runs, rejects mismatched schema versions, test-set versions, or case identity/dimension drift, then delegates to `buildBenchmarkReport`.

- [ ] Write tests for valid metadata and version 1 acceptance.
- [ ] Write tests rejecting missing metadata, malformed revision/version strings, naive timestamps, run ID/timestamp mismatch, and unsupported schema versions.
- [ ] Write tests rejecting cross-test-set comparisons.
- [ ] Run `node --test tests/research/evaluation-run.test.mjs`; confirm expected missing-module failures.
- [ ] Implement the minimal typed validator and comparison wrapper.
- [ ] Run targeted test and existing capability benchmark test.

### Task 2: Define aggregate-only evaluator boundary

**Files:**
- Create: `agent/evaluation/evaluator-boundary.ts`
- Test: `tests/research/evaluator-boundary.test.mjs`

**Interfaces:**
- `EvaluatorAggregateResult`: `schemaVersion: 1`, `evaluationId`, `status: "passed" | "failed" | "blocked"`, `total`, `passed`, `failed`, `blocked`, `recordedAt`, `testSetVersion`.
- `validateEvaluatorAggregateResult(input)` returns a validated aggregate result.
- Reject unknown keys, case identifiers/text, per-case arrays, traces, ordering, prompt/system content, and totals where `passed + failed + blocked !== total`.
- This is a response-shape contract only; it must not fetch, execute, or store hidden tests.

- [ ] Write tests for valid aggregate results and exact count reconciliation.
- [ ] Write tests rejecting extra keys, case IDs/text, arrays/traces, invalid statuses, malformed timestamps, and inconsistent counts.
- [ ] Run targeted test and confirm expected missing-module failures.
- [ ] Implement strict allowlisted-key validation with bounded values.
- [ ] Run targeted tests and the complete research test suite.

### Task 3: Document boundaries and verification

**Files:**
- Modify: `docs/capability-benchmarking.md`
- Modify: `docs/research-self-learning-phase-1.md`

- [ ] Document run metadata, schema versioning, comparability rules, and the aggregate-only response boundary.
- [ ] State clearly that hidden test storage/evaluator isolation is a later phase and is not implemented here.
- [ ] Run `npm test`, `npm run build`, and `npm run typecheck` (the PR CI also runs Worker dry-run bundling and isolated Worker tests).
- [ ] Review diff for runtime activation, network calls, secret access, and production changes; none are permitted.
- [ ] Open a draft PR only. Do not merge or deploy.

