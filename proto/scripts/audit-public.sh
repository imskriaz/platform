#!/bin/bash
# Responsive + error audit for all public pages
ROUTES=("/www" "/www/about" "/www/governing" "/www/engage" "/www/news" "/www/directory" "/www/results" "/www/insights" "/www/leaderboard" "/www/join" "/www/contact" "/www/privacy" "/www/terms")
for W in 390 768 1440; do
  agent-browser set viewport $W 844 >/dev/null 2>&1
  for R in "${ROUTES[@]}"; do
    agent-browser open "http://localhost:3000/#$R" >/dev/null 2>&1
    sleep 1.6
    RES=$(agent-browser eval "JSON.stringify({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, charts: document.querySelectorAll('.recharts-wrapper').length, canvas: document.querySelectorAll('canvas').length})" 2>/dev/null | tr -d '"' | head -c 200)
    echo "$W $R -> $RES"
  done
done
echo "--- errors ---"
agent-browser errors 2>&1 | head -5
