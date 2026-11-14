#!/bin/sh
# Dev only: before/after sheets for a pass.
#   tools/compare-pass.sh <beforeDir> <beforeLabel> <afterDir> <afterLabel> name [name ...]
# Writes <afterDir>/compare-<name>.png for every still both folders have.
B="$1"; BL="$2"; A="$3"; AL="$4"; shift 4
for n in "$@"; do
  if [ -f "$B/$n.png" ] && [ -f "$A/$n.png" ]; then
    python3 "$(dirname "$0")/compare.py" "$A/compare-$n.png" "$BL" "$B/$n.png" "$AL" "$A/$n.png" --h 900 >/dev/null && echo "compare-$n.png"
  else echo "skip $n"; fi
done
