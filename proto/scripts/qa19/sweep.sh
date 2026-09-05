#!/bin/bash
# Redirect + render sweep of the consolidated IA
BASE="http://localhost:3000/#"
check() {
  local route="$1"; local expect="$2"
  out=$(agent-browser open "${BASE}${route}" 2>&1)
  agent-browser wait --load networkidle >/dev/null 2>&1
  sleep 1.2
  hash=$(agent-browser eval "location.hash.slice(1)" 2>/dev/null | tail -1)
  title=$(agent-browser eval "document.title" 2>/dev/null | tail -1)
  errs=$(agent-browser eval "window.__errs||0" 2>/dev/null | tail -1)
  if [ -n "$expect" ]; then
    if [ "$hash" == "$expect" ]; then echo "PASS redirect $route → $hash"; else echo "FAIL redirect $route → got '$hash' want '$expect'"; fi
  else
    if [ "$errs" == "0" ] || [ -z "$errs" ]; then echo "PASS render $route ($title)"; else echo "FAIL render $route errs=$errs"; fi
  fi
}
check "/network" "/directory"
check "/association" "/governance"
check "/settings" "/me?tab=settings"
check "/saved" "/me?tab=saved"
check "/membership-card" "/me?tab=id"
check "/games" "/rewards?tab=play"
check "/cart" "/shop?cart=1"
check "/directory" ""
check "/governance" ""
check "/me?tab=profile" ""
check "/me?tab=saved" ""
check "/me?tab=settings" ""
check "/me?tab=id" ""
check "/me?tab=activity" ""
check "/me?tab=payments" ""
check "/rewards" ""
check "/rewards?tab=play" ""
check "/rewards?tab=ledger" ""
check "/rewards?tab=redeem" ""
check "/shop" ""
check "/network/contacts" ""
check "/network/groups" ""
check "/network/cv-bank" ""
check "/network/blood-bank" ""
check "/messaging" ""
check "/topics" ""
check "/" ""
