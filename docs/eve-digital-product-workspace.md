# Eve digital-product workspace authorization

## Owner-approved scope

The exact active goal is `eve-digital-product-pipeline`, scope `eve_digital_product_pipeline`, project path `products/digital-products/`.

Allowed task types are internal research, planning, development, testing, documentation, and maintenance. This goal authorizes no prospect contact, customer messaging, public publication, selling, negotiation, customer support, fulfillment, payment handling, purchases, paid services, or financial commitments. The owner retains those actions and all protected-branch merges and Production deployments.

The legacy `first-100-revenue-development` goal is retired from the server registry. Existing task history is preserved, but records carrying that retired goal are no longer eligible for autonomous execution or scheduled continuation.

## Repository writer

The `product_workspace_write` tool is available only in the production owner/trusted scheduled runtime. Each call must include a task UUID. Before any GitHub operation, it fetches the task from the authenticated memory Worker and requires:
- status `running`
- goal ID `eve-digital-product-pipeline`
- scope ID `eve_digital_product_pipeline`
- an allowed internal task type
- `mission_authorized=false`
- approved scope containing the exact `products/digital-products/` workspace path

The tool is fixed to repository `molson835-ai/Autonomous-dev-ai`. It may create only `eve/digital-products/<slug>` branches, write small UTF-8 text files under `products/digital-products/`, and open draft pull requests to `main` after verifying every changed path. Writes require expected base/head SHAs and use non-force branch updates. It cannot merge, deploy, write protected branches, run shell commands, or access other repository paths.

Supported file types are HTML, JavaScript, CSS, JSON, Markdown, CSV, text, SVG, and XML. This is not binary XLSX/PDF generation or arbitrary filesystem access. Use only other artifact generators that are explicitly registered and verified.

## Acceptance checks

1. Worker task lookup returns one exact task by UUID and 404 for an unknown task.
2. A running task with the exact digital-product goal can create a branch, write an allowed file, and open a draft PR.
3. A wrong goal, wrong scope, wrong path, wrong task type, non-running task, mission-authorized task, or missing task UUID is rejected before any GitHub request.
4. Path traversal, hidden Git metadata, unsupported extensions, oversized content, stale SHAs, and any PR diff outside the workspace are rejected.
5. eBay workspace access remains limited to its existing dedicated tool and path.
6. The retired first-$100 goal is rejected by task creation, claim, wake-up, and continuation predicates.
7. CI passes. This PR is not permission to merge or deploy; owner approval is required separately.
