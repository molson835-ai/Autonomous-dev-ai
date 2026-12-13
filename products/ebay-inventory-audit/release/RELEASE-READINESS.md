# Release Readiness — Listing & Stock Check

**Package status:** Owner-review draft. Not approved for sale or publication.

## Product contents

| File | Purpose | Current status |
|---|---|---|
| `../index.html` | Browser UI | Existing repository file |
| `../reconcile.mjs` | CSV parsing and reconciliation | Existing repository file; test coverage exists |
| `../samples/sample-active-listings.csv` | Example active listings | Existing repository file |
| `../samples/sample-physical-inventory.csv` | Example physical inventory | Existing repository file |
| `QUICK-START.md` | Customer instructions | Added in this release branch |
| `LISTING-DRAFT.md` | Marketplace copy for owner review | Added in this release branch |

## Verified product behavior from the current implementation

- Reads two CSV files in the browser.
- Requires a listing identifier (SKU/Custom label or Item number) and Quantity.
- Requires an inventory identifier (SKU or Item number) and Quantity.
- Uses matching SKU values when available; can fall back to a shared Item number when SKU is blank on both sides.
- Shows reconciliation summary and issue rows.
- Exports flagged issues as a CSV.
- Does not upload files or modify marketplace listings.

## Packaging notes

The included app expects to be served from a local static web server with the repository folder structure intact. Do not instruct customers to double-click `index.html` from a file manager. The app uses module imports and root-relative sample-file links.

The separate Excel workbook generator is not listed as an included customer deliverable in this package. It must not be advertised as part of the product until it is integrated into the customer workflow and tested as a downloadable workbook.

## Required checks before sale

- [ ] Run the full repository test suite on the release branch.
- [ ] Confirm sample CSV download links work from the deployed page and local static server.
- [ ] Manually run the sample pair and confirm expected mismatch/unmatched rows.
- [ ] Confirm issue-report CSV downloads and opens correctly.
- [ ] Test on a current Android browser and desktop browser.
- [ ] Build an actual customer ZIP with the expected folder layout and verify its contents.
- [ ] Review marketplace-specific digital-product policies and current fees.
- [ ] Owner approves final files, price, listing copy, and publication.

## Claims not yet supported

- No claim of compatibility with every eBay Seller Hub export.
- No claim of validation with paying customers or broad real-world seller data.
- No claim that the Excel workbook generator is included.
- No claim of guaranteed prevention of stockouts, account defects, or lost sales.

## Test evidence

No test result is asserted by this document. Attach the actual CI run and any manual test evidence before marking this package release-ready.

## Automated package acceptance

The repository CI workflow includes a dedicated package job that:

- Runs the repository test suite.
- Reconciles the bundled sample CSV pair and checks the expected issue categories.
- Verifies the exported issue-report CSV contains those categories.
- Assembles the customer ZIP with the app, reconciliation module, sample CSVs, customer guide, package README, and platform launchers.
- Tests the ZIP archive and records its SHA-256 checksum.

The package job is configured to run for the eBay product feature branches and on `main`. A successful job and its downloadable ZIP/checksum artifact are required evidence; a skipped job is not acceptance evidence. The artifact is temporary CI output, not a permanent customer download or publication.

The current release remains an owner-review draft. Passing automated checks does not replace Android/desktop manual testing, marketplace policy and fee review, or owner approval.
