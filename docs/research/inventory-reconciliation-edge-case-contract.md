# Inventory reconciliation prototype: edge-case contract

Status: specification only. This document does not claim the existing workbook has passed these cases.

Related research: [Issue #158](https://github.com/molson835-ai/Autonomous-dev-AI/issues/158).

## Goal

Make a spreadsheet reconciliation safe against silent identifier coercion, ambiguous duplicate keys, and missing numeric values. Preserve source evidence and make every normalization or exclusion visible.

## Required identifier behavior

1. Read SKU / identifier fields as text. Never convert identifiers to numbers.
2. Preserve leading zeros: `00123` and `123` are different identifiers and must not match.
3. Do not silently trim, case-fold, or otherwise normalize identifiers.
4. If an identifier has leading or trailing whitespace, flag it as `Identifier whitespace`. Keep the raw value in the output. Do not match it to a clean value unless a future, separately approved normalization mode explicitly says to do so.
5. Treat null, empty string, and whitespace-only identifiers as missing identifiers; report each affected source row.
6. Keep the original source value and source row reference in every exception.

## Duplicate-key behavior

1. Detect duplicate nonblank identifiers independently in each source before attempting joins.
2. If an identifier occurs more than once in either source, quarantine every row for that identifier from automatic matching.
3. Emit a duplicate exception that lists all affected source row numbers and counts on both sides.
4. Never select a “first”, “last”, or otherwise preferred duplicate row.
5. A duplicate on one side must not be misreported as a normal missing-from-other-source result.

**MVP implementation boundary:** the current browser utility compares SKU and integer quantity only. Unit-cost/decimal comparisons below remain a future contract and are not implemented or claimed by this PR.

## Numeric and missing-value behavior

1. Distinguish a missing value from numeric zero. Blank quantity or unit cost is not zero.
2. If both sides are blank for a compared field, report `Missing on both sides`; do not call it equal.
3. If only one side is blank, report `Missing on one side` and identify which source is missing.
4. Parse numeric values strictly. Reject malformed values rather than coercing them to zero or silently dropping characters.
5. Compare decimal values without binary floating-point rounding surprises. Define and document any accepted precision/tolerance before use.
6. Keep the original text representation alongside any parsed comparison value.

## Matching and reconciliation rules

1. Automatic matching is permitted only for a unique, nonblank, byte-for-byte identical identifier with no flagged whitespace.
2. Classify unmatched clean unique identifiers as `Missing from Export B` or `New in Export B`.
3. Compare only explicitly agreed fields. Do not infer root cause, adjust inventory, or recommend a stock correction.
4. Do not overwrite either source dataset. Produce derived output sheets only.
5. Every output exception must point back to source file label, sheet, and row number.

## Required adversarial test matrix

| Case | Source A | Source B | Expected result |
|---|---|---|---|
| Leading zeros | `00123` | `123` | Two unmatched IDs; never match |
| Whitespace | `SKU-7` | ` SKU-7 ` | Whitespace exception; no automatic match |
| Both blank numeric | quantity blank | quantity blank | Missing on both sides, not equal |
| One blank numeric | cost blank | cost `4.25` | Missing on one side |
| Zero vs blank | quantity `0` | quantity blank | Numeric zero vs missing; exception |
| Duplicate in A | one `A-1` | two `A-1` rows | Quarantine all `A-1` rows; duplicate exception |
| Duplicate in B | two `B-2` rows | one `B-2` | Quarantine all `B-2` rows; duplicate exception |
| Duplicate both sides | two `C-3` rows | two `C-3` rows | Quarantine all four rows; no pairwise guesses |
| Blank identifier | blank / whitespace-only | any | Missing identifier exception |
| Malformed number | `1O` (letter O) | `10` | Invalid numeric value; no coercion |
| Exact clean match | `D-4` | `D-4` | Match, then compare agreed fields |

## Acceptance criteria

- All cases above have automated tests with explicit expected classifications.
- Tests assert no false match for leading-zero, whitespace, or duplicate-key cases.
- Tests assert that blank and zero remain distinct.
- Tests assert source records remain unchanged.
- Tests assert every exception includes source row provenance.
- Repeated runs on identical inputs produce byte-identical normalized results (excluding any intentionally variable run timestamp).
- Control totals reconcile: input row counts, matched unique rows, quarantined duplicate rows, blank-ID rows, and unmatched rows are accounted for exactly once.
- Test output includes counts by classification and a clear pass/fail result.

## Safety and release boundary

- Synthetic fixtures only until separately approved real-data validation.
- No customer files, outreach, public offers, account access, payments, purchases, paid services, or production deployment.
- Passing synthetic tests demonstrates implementation correctness against these fixtures only; it does not establish market demand, customer readiness, or revenue.
- Any normalization policy, fuzzy matching, automatic quantity change, ERP integration, or external activity requires separate owner approval.

## Known status

The initial demo workbook reported 21 seeded exceptions across six categories and identical output across three repeated runs. The following edge cases remain unverified until the specified tests are implemented and executed: leading-zero preservation, whitespace handling, blank numeric values, and duplicates occurring in both source files.
