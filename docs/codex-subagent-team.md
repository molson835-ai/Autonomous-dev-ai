# Codex subagent team for Eve

This repository defines six project-scoped Codex custom agents under .codex/agents/:

| Agent | Responsibility |
|---|---|
| eve-architect | Architecture, decomposition, interfaces, coordination |
| eve-backend-engineer | APIs, Workers, Durable Objects, storage, memory |
| eve-ai-intelligence | Model routing, tool calling, context, inference reliability |
| eve-qa-security | Independent read-only security and regression review |
| eve-product-engineer | Digital products, eBay tools, deterministic generators |
| eve-devops-engineer | CI, GitHub Actions, release readiness, rollback planning |

## Runtime settings

.codex/config.toml enables subagents and caps the session at three concurrent subagent threads. The six roles are available for task-specific delegation; they are not intended to run all at once.

Codex custom agents are configuration profiles, not separate security principals. They inherit the parent session's permissions, tools, provider, and approval settings. Instructions such as read-only express role expectations but do not create an independent sandbox. Set the parent session's permissions and approval mode before delegating.

## Recommended workflow

1. Ask eve-architect to inspect and decompose a bounded task.
2. Delegate only independent workstreams; avoid simultaneous edits to the same files.
3. Use eve-qa-security for an independent review after implementation.
4. Have eve-devops-engineer inspect CI and release readiness.
5. Review all findings and diffs as the owner before approving merge or deployment.

Use static inspection and local tests first. Avoid unnecessary live Eve/model calls to conserve free quotas.

## Owner-controlled operations

Subagents must not spend money, add paid services, change billing, use paid APIs or metered fallbacks, publish products, contact customers, accept payments, fulfill orders, or make commercial commitments. Merging, production deployments, Worker deployments, production secrets/configuration changes, and other external operations require separate explicit owner approval.

The configuration does not itself grant repository write access, shell access, production access, or deployment capability. Availability depends on the Codex client/runtime loading project-scoped configuration.
