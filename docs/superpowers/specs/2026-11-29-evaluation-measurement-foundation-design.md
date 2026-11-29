# Evaluation measurement foundation — phase 2

## Intent
Extend Eve's existing deterministic capability benchmark reporter with reproducible, versioned run metadata and a strict evaluator-result boundary. This gives future learning experiments comparable evidence without giving Eve access to private evaluator cases.

## Goals
- Version evaluation snapshots and bind each result to model/provider, prompt, code revision, and test-set version.
- Validate timestamps, metadata, stable case IDs, evidence references, and version compatibility before comparing runs.
- Define an aggregate-only evaluator response contract that cannot contain case IDs, case text, ordering, per-case traces, or hidden-set details.
- Preserve the existing deterministic reporter and its seven capability dimensions.

## Non-goals
- No hidden-test service, private test storage, evaluator credentials, benchmark execution, network retrieval, dataset download, training, or model calls.
- No runtime tool registration, agent prompt changes, memory writes, Worker changes, or permission expansion.
- No Production or Cloudflare deployment in this milestone.

## Constraints
- Use the existing TypeScript and Node.js `node:test` patterns; add no dependencies.
- CI is read-only and must remain so.
- Keep hidden test cases outside the repository and Eve's access domain.
- A passing CI suite proves code contracts only, not live evaluator isolation or Eve's real-world capability.

## Approaches
- Extend the current benchmark snapshot directly: smallest diff, but mixes execution metadata with individual case outcomes.
- Add a versioned evaluation-run envelope around the existing snapshot and a separate aggregate-only evaluator contract: modest extra types, clearer separation and backward-compatible report calculation.
- Replace the reporter with an external evaluation framework: unnecessary dependencies and execution capabilities, outside this phase.

## Selected approach
Use a versioned envelope and separate aggregate-only contract. Keep `buildBenchmarkReport` deterministic and unchanged in purpose; validate envelope metadata before it is accepted for comparison. Treat evaluator output as opaque aggregate data only.

## Acceptance
Tests prove stable schema versioning, strict metadata validation, compatibility checks, aggregate-only response validation, rejection of hidden-case detail fields, and unchanged existing benchmark reporting. Full repository CI must pass. Open a draft PR only; no merge or deployment.

