#!/bin/bash
# Production-grade sweep: visit routes, collect console/page errors
# Usage: bash sweep-routes.sh <persona> <routes-file>
PERSONA="$1"
ROUTES_FILE="$2"
OUT="/home/z/my-project/scripts/sweep-$PERSONA.txt"
> "$OUT"

echo "== Sweep persona: $PERSONA ==" >> "$OUT"

while IFS= read -r r; do
  [ -z "$r" ] && continue
  case "$r" in \#*) continue;; esac
  agent-browser eval "location.hash='#$r';'nav'" > /dev/null 2>&1
  agent-browser wait 1600 > /dev/null 2>&1
  # page errors (agent-browser prints a bare "✗" marker when there are none)
  PERR=$(agent-browser errors 2>/dev/null | grep -vE "^✓|^\s*✗\s*$|^✗\s*$|^$" | head -5)
  # console errors/warnings only
  CERR=$(agent-browser console 2>/dev/null | grep -E "\[error\]|\[warn\]" | grep -v "React DevTools\|Download the React" | head -5)
  TITLE=$(agent-browser eval "document.title" 2>/dev/null | head -2)
  H1=$(agent-browser eval "const h=document.querySelector('h1');h?h.innerText.slice(0,60):'(no h1)'" 2>/dev/null | head -2)
  if [ -n "$PERR" ] || [ -n "$CERR" ]; then
    echo "❌ $r" >> "$OUT"
    [ -n "$PERR" ] && echo "   PAGE: $PERR" >> "$OUT"
    [ -n "$CERR" ] && echo "   CONS: $CERR" >> "$OUT"
  else
    echo "✓ $r — $H1" >> "$OUT"
  fi
done < "$ROUTES_FILE"
cat "$OUT"
