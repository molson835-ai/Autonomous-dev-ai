#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../../.."
echo "Listing & Stock Check"
echo "Keep this terminal open while using the tool."
echo "Your CSV files are processed in your browser and are not uploaded."
python3 -m http.server 8000 --bind 127.0.0.1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT INT TERM
sleep 1
if command -v open >/dev/null 2>&1; then
  open "http://127.0.0.1:8000/products/ebay-inventory-audit/"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://127.0.0.1:8000/products/ebay-inventory-audit/"
else
  echo "Open http://127.0.0.1:8000/products/ebay-inventory-audit/ in your browser."
fi
wait "$server_pid"
