# Inventory reconciliation engine (Phase 4.1)

This is a pure in-memory comparison engine. It does not parse files, generate workbooks, persist data, call a model, access a network, or modify either source export.

## Input contract

- Two non-empty arrays of at most 500 plain-object rows.
- Each export must have a consistent column set across all its rows. The two exports may use different column names; the caller explicitly maps identifier and comparison columns.
- Identifier columns must exist and identifiers must be strings. Surrounding whitespace is trimmed; matching remains case-sensitive and exact. Identifiers are never numerically coerced, so values such as `00123` retain their leading zeroes.
- One to ten explicit numeric comparison mappings are required. Each mapping names the expected-side column, counted-side column, and either `quantity` or `cost`.
- Comparison values accept finite non-negative numbers or plain decimal strings. Currency symbols, grouping commas, exponent notation, negatives, booleans, objects, and non-finite values are invalid. Empty values are missing, never zero.

## Matching and exceptions

- Duplicate identifiers are flagged on every affected row and excluded from matching; the engine never chooses a “winner”.
- Blank identifiers are flagged. Unique identifiers present on only one side are reported as unmatched.
- Unique exact identifier pairs are compared field by field. Missing and invalid comparison values are distinct exception types. Numeric differences include a signed counted-minus-expected delta.
- The result includes deterministic counts, matches, exception rows, and explicit matching rules. Inputs are read-only.

## Prototype validation

The tests use synthetic fixtures only. A 100-row pair with seeded defects is run three times and the full outputs must be identical. This is an internal deterministic correctness check, not customer validation, proof of demand, or a revenue claim.

## Scope boundary

This step does not add CSV/XLSX parsing, spreadsheet generation, package registration, persistence, owner delivery, publication, outreach, customer data intake, or payment handling. Those are separate reviewed steps.
