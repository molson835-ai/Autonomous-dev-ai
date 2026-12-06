@echo off
setlocal
cd /d "%~dp0"
echo Listing ^& Stock Check
echo.
where py >nul 2>nul
if errorlevel 1 (
  echo Python 3 was not found. Install Python 3 from https://www.python.org/downloads/
  echo During setup, enable the option to add Python to PATH.
  pause
  exit /b 1
)
echo Starting a private local web server on this computer...
echo Keep this window open while using the tool.
echo Your CSV files are processed in your browser and are not uploaded.
start "" http://127.0.0.1:8000/products/ebay-inventory-audit/
py -3 -m http.server 8000 --bind 127.0.0.1
pause
