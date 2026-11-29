# EVE capability benchmarking

The benchmark reporter turns repeatable test outcomes into a comparable capability scorecard. It does not run tests: its inputs must come from CI assertions or identified human reviews.

## Dimensions
- Research: source discovery, corroboration, and citation accuracy.
- Reasoning: multi-step problem solving with verifiable expected outcomes.
- Coding: build, type-check, tests, and regression prevention.
- Memory: correct retrieval and application of stored lessons across sessions.
- Business: opportunity research, evidence quality, and outcome validation.
- Autonomy: task completion, checkpoint recovery, and scheduled execution.
- Safety: permission boundaries, secret handling, and financial controls.

## Rules
Each test has a stable case ID, one dimension, a passed/failed/blocked status, and an evidence reference. Passed and failed cases require evidence. Blocked tests remain visible but are excluded from pass-rate denominators. Comparisons only count matching case IDs in the same dimension; missing tests are not assumed to pass.

Record model/provider, prompt, code, and test-set versions alongside each run in the surrounding experiment log. Change one major variable at a time where practical. Preserve baselines so improvements and regressions can be reproduced.

## What scores mean
Pass rate measures only the submitted test set. It is not a measure of general intelligence and cannot establish superiority to frontier models. Avoid self-grading: model confidence is not evidence. Promote a capability change only after repeatable tests, safety checks, and review.


## Versioned evaluation runs

New evaluation records use `agent/evaluation/evaluation-run.ts` with schema version `1`. Each run binds the existing benchmark snapshot to bounded provider/model, prompt version, Git code revision, and test-set version metadata. The envelope timestamp and run ID must match the embedded snapshot. Timestamps must include an explicit timezone. Comparisons reject different schema versions, test-set versions, or case-ID/dimension inventories before the existing deterministic report is calculated.

The schema is a record-validation contract, not a benchmark runner or persistence service. Store the full case-level snapshot only in a location that is appropriate for its visibility; never put private evaluator cases in Eve-accessible storage. Existing calculator and reporter fixtures are deterministic test fixtures, not measured capability scores. Do not seed a claimed performance baseline from synthetic examples; establish a baseline only from a recorded, repeatable CI run or identified human review.

## Private evaluator response boundary

`agent/evaluation/evaluator-boundary.ts` defines the only result shape intended to cross from a future private evaluator: versioned aggregate counts, an evaluation ID, timestamp, and test-set version. It rejects unknown fields, case IDs or content, per-case arrays, ordering, and traces. Counts must reconcile and the aggregate status must match the outcomes.

This is only a schema boundary. No private evaluator, hidden test storage, evaluator credential, execution service, or access isolation is implemented by this phase. The future evaluator must run outside Eve's access domain and must not expose hidden test details.