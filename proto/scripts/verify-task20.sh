#!/bin/bash
# Verify new Task-20 features on the dev server (3001, member persona by default via hash)
B=http://localhost:3001
AB="agent-browser"
$AB set viewport 1440 900 >/dev/null 2>&1

echo "=== A. new routes render ==="
for r in "/fundraising" "/fundraising?tab=donors" "/fundraising?tab=mine" "/games" "/settings" "/rewards" "/rewards?tab=ledger" "/rewards?tab=redeem" "/companies" "/companies/co-02" "/events" "/me"; do
  $AB open "$B/#$r" >/dev/null 2>&1; sleep 1.2
  ERR=$($AB errors 2>/dev/null | grep -c "✗\|error" || true)
  TITLE=$($AB get title 2>/dev/null)
  echo "$r → $TITLE (errors:$ERR)"
done

echo ""
echo "=== B. redirects land ==="
for r in "/me?tab=settings" "/games" "/cart" "/saved"; do
  $AB open "$B/#$r" >/dev/null 2>&1; sleep 1.4
  echo "$r → $($AB eval 'location.hash' 2>/dev/null)"
done

echo ""
echo "=== C. nav badges (Home/Network/Association live counts) ==="
$AB open "$B/#/directory" >/dev/null 2>&1; sleep 1.2
$AB eval "(() => {
  const items = [...document.querySelectorAll('nav[aria-label=Primary] button')];
  return items.map(b => (b.getAttribute('aria-label')||b.textContent||'').trim().slice(0,60)).join(' | ');
})()"

echo ""
echo "=== D. chat rail (docked, no floating pill) ==="
$AB open "$B/#/events" >/dev/null 2>&1; sleep 1.2
$AB find role button click --name "Messaging" >/dev/null 2>&1; sleep 1
$AB eval "(() => {
  const rail = document.querySelector('aside[role=dialog][aria-label*=Messaging]');
  const pill = document.querySelector('button[aria-label^=\"Messaging —\"]');
  const shell = document.querySelector('.st-surface');
  return JSON.stringify({
    railOpen: !!rail,
    railRight: rail ? Math.round(window.innerWidth - rail.getBoundingClientRect().right) : null,
    railWidth: rail ? Math.round(rail.getBoundingClientRect().width) : null,
    floatingPillStillThere: !!pill,
    shellPaddingRight: shell ? getComputedStyle(shell).paddingRight : null,
  });
})()"

echo ""
echo "=== E. subheader has NO search box; main search contextual ==="
$AB open "$B/#/events" >/dev/null 2>&1; sleep 1.2
$AB eval "(() => {
  const mainSearch = document.querySelector('div[role=search] input');
  const subSearch = [...document.querySelectorAll('input[type=search]')].filter(i => i.closest('.border-t'));
  return JSON.stringify({
    mainPlaceholder: mainSearch ? mainSearch.placeholder : null,
    subheaderSearchCount: subSearch.length,
  });
})()"
$AB open "$B/#/governance" >/dev/null 2>&1; sleep 1.2
$AB eval "document.querySelector('div[role=search] input') ? document.querySelector('div[role=search] input').placeholder : 'none'"

echo ""
echo "=== F. fundraising page content ==="
$AB open "$B/#/fundraising" >/dev/null 2>&1; sleep 1.2
$AB eval "document.body.innerText.includes('Fundraiser toolkit') && document.body.innerText.includes('Donor wall') ? 'toolkit+tabs OK' : 'MISSING'"
$AB open "$B/#/fundraising?tab=donors" >/dev/null 2>&1; sleep 1
$AB eval "document.body.innerText.includes('Top causes') ? 'donor wall OK' : 'MISSING'"

echo ""
echo "=== G. companies entrepreneurship ==="
$AB open "$B/#/companies" >/dev/null 2>&1; sleep 1.2
$AB eval "document.body.innerText.includes('For entrepreneurs') && document.body.innerText.includes('Founder-run') ? 'tools card OK' : 'MISSING'"
$AB open "$B/#/companies/co-02" >/dev/null 2>&1; sleep 1.2
$AB eval "document.body.innerText.includes('Showcase') ? 'showcase tab OK' : 'MISSING'"

echo ""
echo "=== H. settings page standalone ==="
$AB open "$B/#/settings" >/dev/null 2>&1; sleep 1.2
$AB eval "document.body.innerText.includes('Profile & view') && document.body.innerText.includes('Settings') ? 'settings page OK' : 'MISSING'"
$AB open "$B/#/settings?sec=notifications" >/dev/null 2>&1; sleep 1.2
$AB eval "document.body.innerText.includes('Delivery channels') || document.body.innerText.includes('notifications') ? 'sec deep-link OK' : 'MISSING'"

echo ""
echo "=== I. rewards = points hub, earn-everywhere grid ==="
$AB open "$B/#/rewards" >/dev/null 2>&1; sleep 1.2
$AB eval "(() => {
  const t = document.body.innerText;
  return JSON.stringify({
    earnGrid: t.includes('Earn points everywhere'),
    playTabGone: !t.includes('Play & earn'),
    gamesLink: t.includes('Play games'),
    fundraisingLink: t.includes('Give to causes'),
  });
})()"
$AB open "$B/#/games" >/dev/null 2>&1; sleep 1.2
$AB eval "document.body.innerText.includes('Games arcade') && document.body.innerText.includes('Arcade leaderboard') ? 'games standalone OK' : 'MISSING'"

echo ""
echo "=== J. persona menu nested (Preferences + Demo disclosures) ==="
$AB open "$B/#/directory" >/dev/null 2>&1; sleep 1.2
$AB find role button click --name "Account menu" >/dev/null 2>&1; sleep 0.8
$AB eval "(() => {
  const t = document.body.innerText;
  return JSON.stringify({
    workspaceGroup: t.includes('My workspace'),
    settingsItem: t.includes('Settings'),
    preferencesDisclosure: t.includes('Preferences'),
    demoDisclosure: t.includes('Demo personas'),
  });
})()"

echo ""
echo "=== K. mobile 390px overflow spot-check ==="
$AB set viewport 390 844 >/dev/null 2>&1
for r in "/fundraising" "/games" "/settings" "/rewards" "/companies/co-02"; do
  $AB open "$B/#$r" >/dev/null 2>&1; sleep 1.3
  $AB eval "document.documentElement.scrollWidth - document.documentElement.clientWidth"
done
$AB set viewport 1440 900 >/dev/null 2>&1
echo "done"
