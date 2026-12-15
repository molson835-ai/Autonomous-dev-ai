# Eve Neuron Efficiency Baseline

Status: initial audit; measurements are historical diagnostic snapshots, not a current production benchmark.

## Guardrails

This work must not reduce research depth, output completeness, independent verification, authorization checks, or deliverable quality. Keep the existing 7,000-neuron local safety target and its headroom unchanged. Do not reset or bypass quota accounting, enable paid providers, or trigger Eve runtime calls for repository-only optimization work.

## Existing instrumentation

`agent/lib/model-input-profile.mjs` already emits numeric-only request measurements:
- prompt message count;
- system, developer, user, assistant, tool-result, and other content character counts;
- total prompt content characters;
- tool count and serialized tool-schema character count;
- provider input/output tokens and reported cache usage, when available.

The profiler deliberately does not log prompt text, tool descriptions, schemas, or user data. Reuse this instrumentation rather than adding content-bearing logs.

## Historical diagnostic observations

The following figures were reported in earlier owner diagnostics and are retained as leads for a fresh baseline, not as a synchronized single-request measurement:

| Observation | Reported value | Interpretation |
|---|---:|---|
| Fresh-start uncached input estimate | 71,883 tokens | Large initial context; needs current request-level breakdown |
| System content | 10,244 characters | Candidate for instruction deduplication review |
| Tool schemas | 2,100 characters | Already bounded in the cited diagnostic; not currently the largest known character bucket |
| Conversation content | approximately 9,000 characters | Candidate for checkpoint/reuse review |

These figures mix token and character units and may come from separate diagnostic samples. They must not be added together or treated as a precise percentage breakdown. The next baseline must capture all fields from the same model request and compare provider-reported uncached input tokens with cache-read tokens.

## Initial priority hypotheses

1. **System/developer prompt composition.** Inspect duplicated instructions and repeated static context. Change only after proving semantic equivalence with regression tests.
2. **Conversation and memory context.** Prefer relevant compact checkpoints over replaying old conversation excerpts, while preserving evidence and provenance. Do not truncate relevant source material merely to save tokens.
3. **Repeated execution and tool round trips.** Reuse verified intermediate artifacts and deterministic results. Never skip independent verification or rerun completed stages without a reason.

Tool-schema overhead is also measured and should be monitored, but the historical sample does not justify prioritizing schema removal over prompt/history analysis.

## Measurement protocol

For each representative task, record from the same request:
- model identifier and task class;
- prompt message count;
- per-role content character counts;
- tool count and schema characters;
- provider input and output tokens;
- cache-read, cache-write, and uncached input tokens when reported;
- number of model calls and retries;
- completed deliverables and verification outcomes.

Compare like-for-like tasks. Report missing provider telemetry as unknown, never zero. Do not infer neuron savings from character counts alone.

## Acceptance criteria for any optimization

- Existing functional and safety tests pass.
- Golden task outputs retain required sections, artifacts, and verification evidence.
- No reduction in research scope or output completeness.
- No increase in failed tasks, retries, or unverified claims.
- Savings are demonstrated with comparable provider usage telemetry.
- No Eve runtime or paid provider is required to validate repository-only changes.

## Next step

Collect a synchronized request-level baseline using the existing profiler. Then choose the smallest code change supported by that evidence. Avoid changing compaction thresholds, model output limits, provider selection, or global validator bounds without a separate measured case.
