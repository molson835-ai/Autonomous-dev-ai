# XLSX inventory discrepancy generator (Phase 4.2)

## Purpose

This phase provides a deterministic in-memory XLSX generator for the inventory reconciliation engine from Phase 4.1. It uses ExcelJS 4.4.0, pinned exactly in `package.json`, under its MIT license. The generator and independent verifier are implemented and covered by tests; this is a specific inventory discrepancy workbook, not a general spreadsheet product factory.

The generator is registered as `xlsx-inventory-checker` version `1.0.0` for the `xlsx` format in a runtime-neutral registry. The Cloudflare Worker uses that metadata only to validate package manifests; it does not import ExcelJS or execute the generator. The Worker uses the registry metadata to validate package manifests; it does not import ExcelJS or execute the generator. Package metadata persistence is implemented by the Worker. An owner-authenticated route at `apps/web/app/api/owner/product-packages/[id]/download/route.ts` reads a stored ready package, regenerates and independently verifies the workbook, compares its SHA-256 to the manifest, and streams the bytes to the owner. The route does not persist workbook bytes. The inspected mainline baseline does not yet include the Eve-facing package-creation tool or Owner Console package-review UI; those are under review in PRs #229 and #230, not merged or deployed. This generator does not publish listings, contact customers, or handle payments.

## Input contract

The JSON specification accepts only:

- Optional `title` (1–100 characters).
- `expectedRecords` and `countedRecords`: non-empty arrays of at most 500 scalar-object rows per side.
- Explicit expected/counting identifier-column names.
- One to ten comparison mappings with distinct names, existing field mappings, and `quantity` or `cost` kinds.

The reconciliation engine remains the source of matching and exception semantics. Identifiers remain trimmed, case-sensitive exact strings; leading zeroes are preserved. Blank values are not treated as zero. Duplicate identifiers are not guessed or matched.

## Workbook layout

The generated workbook contains exactly three visible worksheets:

1. **Summary** — expected/counting row counts, matched identifiers, clean matches, and exception count.
2. **Reconciliation** — one row per unique matched identifier, expected and counted values, status, and Excel formulas with independently computed cached results for non-zero numeric differences. Exact zero differences are stored as numeric zero because ExcelJS 4.4.0 does not preserve a cached formula result of zero when reopening the file.
3. **Exceptions** — one row for every engine exception, including duplicates, ambiguous counterparts, missing/invalid values, and unmatched identifiers.

Text values are written as text, not formulas. The workbook has no macros, external workbook references, hyperlinks, images, hidden sheets, hidden rows/columns, or defined names. The generator creates a new workbook rather than importing user-provided workbook content.

## Independent verification

After serialization, the verifier opens the emitted bytes into a fresh ExcelJS workbook and checks:

- Exact sheet names and order, visibility, and absence of hidden rows/columns, hyperlinks, rich text, and images.
- Summary metrics and worksheet headers.
- Row counts and identifiers/statuses against the reconciliation result.
- Expected/counting values, every allowed non-zero difference formula and its cached result, plus exact numeric zero values for equal comparisons.
- No formulas outside the expected difference cells and no external-reference syntax.
- No defined names.

Output is capped at 5 MiB. The function returns the bytes, constant safe filename, media type, SHA-256 digest, reconciliation result, and verification result. A verification failure throws; no bytes are delivered or persisted.

## Dependency

- `exceljs@4.4.0` — MIT license.
- Node.js runtime requirement remains the repository's existing Node >=24.
- No paid service, network call, model call, shell execution, or dynamic package installation is used by the generator.

## Validation limits

Tests use synthetic data only. They check deterministic repeated output, leading-zero identifiers, numeric formulas and cached results, missing/duplicate/unmatched cases, formula-looking text values, corrupt bytes, and output bounds.

These are internal implementation checks only. They do not establish customer validation, marketplace compliance, demand, sales, or revenue.

## Not included

- CSV or XLSX upload/parsing.
- Eve-facing product package creation/read-back tool.
- Owner Console product-package list/detail review UI.
- General-purpose spreadsheet generation beyond the registered inventory discrepancy workbook.
- PDF generation or multi-file ZIP delivery.
- Customer data or customer-facing claims.
- Marketplace publication, outreach, sales, payments, or fulfillment.
- Other product formats not listed in the registered generator registry.
