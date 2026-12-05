# Listing & Stock Check — Customer Quick Start

## What this tool does

Listing & Stock Check compares two CSV files:

1. An export of your active marketplace listings.
2. A current count of the physical items you actually have.

It reports records that do not match and quantity differences so you can review them. It does not change your listings or inventory.

## Before you start

- Export a **complete** active-listings CSV from your marketplace.
- Prepare a physical-inventory CSV from a recent count.
- Make sure both files have a usable identifier and a quantity column.
- Keep an unchanged backup of your original files.

The tool accepts CSV files only. Each file must be no larger than 10 MB and contain no more than 100,000 data rows.

## Required columns

| File | Required fields | Optional fields |
|---|---|---|
| Active listings | SKU (also called Custom label) **or** Item number; Quantity | Title |
| Physical inventory | SKU **or** Item number; Quantity | Title, Location |

Header names may have common aliases, but marketplace export formats vary. If a header is not recognized, rename the header cell in a copy of the CSV and try again. Do not rename or rearrange data values.

### How matching works

- The tool matches by SKU when a usable SKU is present.
- If SKU is blank, it can match by Item number only when both files contain the same Item number.
- An Item number is never compared with a SKU.
- A blank physical-inventory Quantity is treated as missing data, not as zero.
- The active listing's quantity is reference information only. It is not proof of physical stock.

## Run a reconciliation

1. Open the Listing & Stock Check page, or run the included folder using a local static web server.
2. Select the active-listings CSV.
3. Select the physical-inventory CSV.
4. Tap **Run reconciliation**.
5. Review the summary and every flagged row.
6. Tap **Export issue report CSV** to save the exceptions for follow-up.

To try the tool first, use the two sample CSV files included in the package. The sample data intentionally contains a quantity mismatch and items present on only one side.

## Running the included files locally

Keep the included folder structure intact. From the package's parent folder, start a local static server:

```sh
python -m http.server 8000
```

Then open:

```
http://localhost:8000/products/ebay-inventory-audit/
```

Do not open index.html directly as a file. The app uses module imports and sample-file paths that expect it to be served over HTTP.

## Understanding results

- **Errors** identify data or inventory/listing discrepancies that need review.
- **Warnings** identify incomplete or ambiguous data that should be checked.
- **Matched SKUs** counts records matched using SKU.
- **Matched by item number** counts records matched using the shared Item number fallback.
- **Physical stock qty** comes from the physical-inventory file's Quantity column.
- **eBay listed qty (reference only)** is displayed for context and is not used as a physical count.

A flagged row is a prompt to investigate, not an instruction to edit a listing. Check the item, location, and source files before taking action.

## Privacy

The comparison runs in your browser. The selected CSV contents are read locally by the page and are not uploaded to a server by the reconciliation tool. The tool does not ask for marketplace credentials or API keys and does not connect to or modify your seller account.

Use a trusted device. Avoid selecting files containing personal or customer information that is not needed for the reconciliation.

## Important limitations

- CSV only; Excel .xlsx files are not accepted as inputs.
- No direct marketplace API connection or live account verification.
- No automatic listing edits, inventory edits, fee calculations, profit calculations, tax calculations, or valuations.
- Header compatibility is not guaranteed for every marketplace export version.
- Use a complete active-listings export; partial exports can create misleading unmatched records.
- This product has not yet been validated across real seller exports or with paying customers.

Always verify results against your source records before changing stock or listings.
