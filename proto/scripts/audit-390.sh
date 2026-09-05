#!/bin/bash
# 390px overflow audit across all routes
cd /home/z/my-project
agent-browser set viewport 390 844 > /dev/null 2>&1

ROUTES=(
  "/"
  "/www"
  "/www/about"
  "/www/governing"
  "/www/news"
  "/www/directory"
  "/www/contact"
  "/www/join"
  "/www/leaderboard"
  "/network"
  "/network/contacts"
  "/network/groups"
  "/network/groups/g-01"
  "/jobs"
  "/jobs/j-02"
  "/events"
  "/events/ev-2"
  "/rewards"
  "/webmail"
  "/settings"
  "/membership-card"
  "/card/m-009"
  "/onboarding"
  "/me"
  "/me?tab=payments"
  "/governance/committee/cm-1"
  "/companies"
  "/shop"
)

FAIL=0
for r in "${ROUTES[@]}"; do
  agent-browser open "http://localhost:3000/#$r" > /dev/null 2>&1
  sleep 1.8
  SW=$(agent-browser eval "document.documentElement.scrollWidth" 2>/dev/null | tail -1 | tr -d '"')
  if [ "$SW" -gt 394 ] 2>/dev/null; then
    echo "OVERFLOW: $r scrollWidth=$SW"
    FAIL=1
  else
    echo "OK: $r ($SW)"
  fi
done
echo "----"
if [ $FAIL -eq 0 ]; then echo "ALL ROUTES CLEAN at 390px"; else echo "SOME ROUTES OVERFLOW"; fi
