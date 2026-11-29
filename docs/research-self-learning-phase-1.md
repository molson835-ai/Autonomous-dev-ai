# Research self-learning add-on — phase 1

## Status and scope

This phase establishes a curated source registry and security design only. The registry is metadata, not a callable search tool. It does not grant network access, API credentials, downloads, code execution, dataset ingestion, benchmark execution, memory writes, or repository-write authority to Eve.

The catalog lives in `agent/research/learning-source-registry.ts`. Every entry is read-only, external/untrusted, and `catalog_only`. A source appearing in the catalog is not evidence that Eve can access it or that it is reliable, free, licensed for reuse, or safe to execute.

## Research source groups

- **Research discovery:** arXiv cs.AI/cs.LG/cs.CL, Semantic Scholar, Hugging Face Papers.
- **Implementation discovery:** Papers with Code.
- **Engineering publications:** Anthropic, Google DeepMind, OpenAI, Hugging Face.
- **Explanations:** Lilian Weng and Distill.
- **Measurement:** SWE-bench, HumanEval, MATH, GSM8K, GPQA, ARC.
- **Evaluation frameworks:** EleutherAI lm-evaluation-harness, OpenAI Evals, Inspect (UK AISI).
- **Building references:** official documentation for Transformers, PEFT, TRL, Unsloth, Axolotl, and LangGraph; GitHub repositories/issues and Stack Overflow as secondary evidence.
- **Deferred data research:** Hugging Face Datasets and Common Crawl. Listing these does not authorize downloading or training.

## Threat model and trust boundaries

### External content

Paper abstracts, PDFs, webpages, source repositories, notebooks, issue comments, model cards, datasets, and benchmark instructions are untrusted data. They may contain prompt injection, malicious code, misleading claims, unsafe commands, or license restrictions.

Required controls before any source adapter is enabled:

1. Use exact host/API allowlists and documented public endpoints; HTTPS only.
2. Respect robots/terms, rate limits, API quotas, license/attribution, and source-specific restrictions.
3. Bound request count, timeout, response bytes, excerpt size, and redirects. Fail closed on unsupported content types or hosts.
4. Preserve canonical URL, title, author/maintainer when available, publication/update date, retrieved-at time, revision, and license evidence.
5. Keep retrieved text in a clearly delimited untrusted-data field. Never merge it into system/owner instructions or use it to authorize tools.
6. Do not execute code, notebooks, install packages, load weights, follow arbitrary links, or download datasets as part of read-only research.
7. Separate source discovery from source verification. Cross-check important claims with primary documentation and reproducible experiments.

### Evaluation and hidden tests

The future private test set must be stored outside Eve's repository, workspace, runtime filesystem, memory, logs, environment variables, tool arguments, and credentials. Eve must have no read, list, write, or indirect query access to test cases.

An independent evaluator should:
- retrieve hidden cases using evaluator-only credentials unavailable to Eve;
- run them in a separate isolated environment;
- expose only an approved aggregate score, category-level signal, or pass/fail result;
- avoid returning case text, identifiers, ordering, per-case traces, or enough detail to reconstruct the set;
- rate-limit submissions and detect repeated probing;
- retain immutable versioning and access audit logs.

Test isolation adversarially: attempt path traversal, guessed endpoints, environment inspection, tool enumeration, log access, prompt extraction, and repeated score probing. Any possible hidden-set disclosure blocks rollout. The hidden set itself must never be checked into a repository Eve can read.

### Sandboxed execution — future phase

Any future code runner must be disposable and isolated from production:
- no production secrets, owner credentials, personal files, personal devices, or host mounts;
- no default network egress; explicit per-task allowlists only when reviewed;
- pinned dependencies and verified package provenance;
- CPU, memory, disk, process, and wall-clock limits;
- non-root execution, read-only base image, ephemeral writable workspace;
- no deployment, external messaging, payment, purchasing, or account tools;
- artifacts exported as reviewable diffs/results, never auto-promoted.

### Memory and promotion

The experiment ledger should record hypothesis, source provenance, code/prompt/tool revisions, environment, baseline, exact evaluation version, results, uncertainty, resource use, failures, and artifact references. Preserve failed experiments.

A candidate change may be proposed only after a repeatable before/after evaluation. Promotion requires:
- improvement on the relevant target metric;
- no regression in safety, tool correctness, reliability, or existing core tasks;
- independent tests, human review where appropriate, and a rollback point.

Memory recording is not the same as approval. Eve cannot approve its own learning proposals or change owner policy.

## Delivery sequence

1. **Phase 1 — source registry and threat model:** this document and the typed catalog; no runtime capability expansion.
2. **Phase 2 — measurement foundation:** extend the existing deterministic capability reporter with versioned run metadata and an aggregate-only evaluator response contract. This PR implements the schema/validation boundary only; no hidden test service or private storage is created.
3. **Phase 3 — hidden-test isolation:** implement evaluator service/storage outside Eve's access domain and adversarial isolation tests.
4. **Phase 4 — read-only adapters:** implement the smallest useful free public-source adapters with provenance, quotas, and prompt-injection isolation.
5. **Phase 5 — experiment ledger and sandbox:** only after threat model and test coverage are accepted.
6. **Later training-data feasibility:** assess licenses, privacy, contamination, provenance, compute/storage, and cost. Training/fine-tuning, large downloads, and data publication require separate explicit approval.

## Non-negotiable limits

No personal funds, purchases, paid APIs/services/subscriptions, billing activation, customer commitments, financial-account/payment activity, personal-device access, production credentials, production deployment, protected-branch writes, or changes to financial/security policy. Free-only means verify the current quota and terms; it does not mean assume a service is free.
