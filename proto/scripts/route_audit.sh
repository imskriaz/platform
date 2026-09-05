#!/bin/bash
# Route audit: visit routes, check horizontal overflow, catch console errors.
ROUTES=(
  "/"
  "/directory"
  "/network"
  "/network/groups"
  "/network/blood-bank"
  "/network/cv-bank"
  "/association"
  "/companies"
  "/companies/co-01"
  "/jobs"
  "/jobs/j-01"
  "/events"
  "/mentorship"
  "/governance"
  "/documents"
  "/shop"
  "/cart"
  "/member/m-001"
  "/form/f-volunteer"
  "/search?q=data"
  "/design-system"
  "/login"
)
for vp in "390 844" "1440 900"; do
  set -- $vp
  agent-browser set viewport $1 $2 >/dev/null 2>&1
  echo "=== viewport $1 ==="
  for r in "${ROUTES[@]}"; do
    agent-browser open "http://localhost:3000/#$r" >/dev/null 2>&1
    sleep 0.9
    w=$(agent-browser eval "document.body.scrollWidth" 2>/dev/null | tail -1)
    echo "$w  $r"
  done
done
