# Eve-native specialist agents

Eve declares six local specialists under `agent/subagents/<name>/`: Architect, Backend Engineer, AI Intelligence, QA & Security, Product Engineer, and DevOps.

## Simple operating model

- Root Eve remains the coordinator and owns authorization, task lifecycle, state-changing tools, artifact creation, verification, checkpoints, and final reporting.
- Specialists are on-demand advisors. Normally invoke one specialist sequentially for a task; add QA only when risk justifies the extra inference. Do not fan out by default.
- Each child receives only the message sent by the parent. The parent must include all relevant non-sensitive context and acceptance criteria.
- Specialists are exposed as deferred tools: root Eve discovers them with `eve__search` and invokes them with `eve__tool`. Every specialist has bounded, read-only repository inspection. Only AI Intelligence receives the existing bounded public-research tools; QA also receives read-only artifact inspection.
- Each specialist explicitly reuses the root session's sandbox to avoid redundant sandbox templates. This shares the filesystem only; `defaultTools: false` keeps shell and other built-in tools disabled, and each child retains only its own authored read-only tools.
- No child has repository write, shell, merge, deployment, publishing, customer-contact, payment, purchase, or spending tools.

## Model and quota

Root and children use the same direct Cloudflare Workers AI model factory and existing neuron reservation/settlement middleware. Optional Gemini/Groq fallbacks keep their existing explicit no-billing enablement policy. No new provider, AI Gateway route, paid dependency, or service is introduced.

Each specialist has a 40,000 uncached-input-token session ceiling and a 2,000 output-token ceiling. All child calls consume the same Worker quota ledger; delegation is not free. Eve must prefer deterministic tools and stop when the shared quota guard reports exhaustion.

## Verification

CI's Eve build is the authoritative check that the installed Eve package discovers local subagents and detects naming/configuration collisions. Unit tests verify the six declarations, common guarded model, session limits, and restricted child tool surfaces.

This change does not prove Production has been deployed or that any specialist has run in a live session. Runtime delegation requires a later owner-approved deployment and Agent Run evidence. No deployment is included.
