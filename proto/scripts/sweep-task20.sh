#!/bin/bash
# Full member route sweep — all pages render with zero page errors
B=http://localhost:3001
AB="agent-browser"
ROUTES=(
  "/" "/directory" "/network/contacts" "/network/groups" "/network/groups/g-01"
  "/network/blood-bank" "/network/cv-bank" "/companies" "/companies/co-01" "/companies/co-02" "/companies/co-04"
  "/jobs" "/jobs/j-01" "/events" "/events/ev-1" "/events/ev-5" "/fundraising" "/fundraising?tab=donors" "/fundraising?tab=mine"
  "/mentorship" "/governance" "/governance/committee/cm-01" "/documents" "/shop" "/cart"
  "/articles" "/articles/art-101" "/support" "/assistant" "/games" "/courses" "/rewards" "/rewards?tab=ledger" "/rewards?tab=redeem"
  "/notifications" "/messaging" "/topics" "/webmail" "/settings" "/settings?sec=notifications" "/me" "/me?tab=saved" "/me?tab=id"
  "/member/m-001" "/search?q=data" "/onboarding"
)
FAIL=0
for r in "${ROUTES[@]}"; do
  $AB open "$B/#$r" >/dev/null 2>&1
  sleep 1.1
  E=$($AB errors 2>/dev/null | grep -c "Error\|✗" || true)
  T=$($AB get title 2>/dev/null)
  if [ "$E" != "0" ]; then FAIL=1; echo "✗ $r — errors:$E ($T)"; else echo "✓ $r — $T"; fi
done
echo "sweep-fail=$FAIL"
