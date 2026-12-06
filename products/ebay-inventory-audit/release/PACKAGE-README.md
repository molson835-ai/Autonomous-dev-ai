# Listing & Stock Check — Downloadable Package

## Start on Windows

1. Extract the ZIP file completely.
2. Open the extracted `Listing-Stock-Check` folder.
3. Double-click `START-HERE-Windows.bat`.
4. Your browser opens the tool. Keep the black command window open while using it.
5. Select the active-listings CSV and physical-inventory CSV, then run the reconciliation.

Windows requires Python 3. If the launcher says Python is missing, install Python 3 from https://www.python.org/downloads/ and enable the option to add Python to PATH. Then run the launcher again.

## Start on macOS or Linux

Open a terminal in the extracted `Listing-Stock-Check` folder and run:

```sh
sh products/ebay-inventory-audit/release/START-HERE-Mac-Linux.sh
```

## Included

- Browser-based Listing & Stock Check application
- CSV reconciliation module
- Active-listings and physical-inventory sample CSVs
- Customer quick-start guide
- Windows and macOS/Linux launchers

The package intentionally excludes internal marketplace listing drafts and release-readiness notes.

## Privacy and limits

The reconciliation reads the selected CSV files locally in your browser. It does not upload the files, sign in to a marketplace, or edit listings. CSV only; .xlsx files are not accepted. Each input is limited to 10 MB and 100,000 data rows.

Read `products/ebay-inventory-audit/release/QUICK-START.md` before using real inventory data. Always check results against your source records before changing stock or listings.

## Troubleshooting

- Do not double-click `index.html`; use the launcher so the app is served over localhost.
- Keep the launcher/terminal window open while the app is in use.
- If port 8000 is already occupied, close the other local server and try again.
- If the browser does not open automatically, visit http://127.0.0.1:8000/products/ebay-inventory-audit/.
