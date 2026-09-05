#!/bin/bash
B=http://localhost:3001
AB="agent-browser"
$AB set viewport 1440 900 >/dev/null 2>&1

echo "=== B2. redirects (member) ==="
$AB open "$B/#/me?tab=settings" >/dev/null 2>&1; sleep 1.8
echo "/me?tab=settings → $($AB eval 'location.hash' 2>/dev/null)"

echo "=== C2. nav badges with counts ==="
$AB open "$B/#/directory" >/dev/null 2>&1; sleep 1.2
$AB eval "(() => {
  const items = [...document.querySelectorAll('nav[aria-label=Primary] button')];
  return items.map(b => (b.getAttribute('aria-label')||'').trim()).join(' | ');
})()"

echo "=== D2. chat rail docked ==="
$AB open "$B/#/events" >/dev/null 2>&1; sleep 1.2
$AB find role button click --name "Messaging" >/dev/null 2>&1; sleep 1
$AB eval "(() => {
  const rail = document.querySelector('aside[role=dialog]');
  const shell = document.querySelector('.st-surface');
  return JSON.stringify({
    railOpen: !!rail,
    railW: rail ? Math.round(rail.getBoundingClientRect().width) : 0,
    railRightEdge: rail ? Math.round(window.innerWidth - rail.getBoundingClientRect().right) : null,
    shellPadRight: shell ? getComputedStyle(shell).paddingRight : null,
    headerShrunk: document.querySelector('header') ? Math.round(document.querySelector('header').getBoundingClientRect().right) : null,
  });
})()"
$AB screenshot /home/z/my-project/download/qa-20-chat-rail.png >/dev/null 2>&1
# close via Escape
$AB press Escape >/dev/null 2>&1; sleep 0.6
$AB eval "(() => { const rail = document.querySelector('aside[role=dialog]'); return rail ? 'rail still open' : 'rail closed (Esc)'; })()"

echo "=== H2. settings standalone (member) ==="
$AB open "$B/#/settings" >/dev/null 2>&1; sleep 1.2
$AB eval "(() => { const t = document.body.innerText; return JSON.stringify({ page: t.includes('Settings'), profileView: t.includes('Profile & view'), security: t.includes('Sign-in & security'), data: t.includes('Data & privacy') }); })()"
$AB screenshot /home/z/my-project/download/qa-20-settings.png >/dev/null 2>&1

echo "=== I2. rewards points hub (member) ==="
$AB open "$B/#/rewards" >/dev/null 2>&1; sleep 1.2
$AB eval "(() => { const t = document.body.innerText; return JSON.stringify({ earnGrid: t.includes('Earn points everywhere'), playGone: !t.includes('Play & earn'), gamesLink: t.includes('Play games'), fundLink: t.includes('Give to causes') }); })()"
$AB screenshot /home/z/my-project/download/qa-20-rewards.png >/dev/null 2>&1

echo "=== J2. persona menu nested groups (member) ==="
$AB open "$B/#/directory" >/dev/null 2>&1; sleep 1.2
$AB find role button click --name "Account menu" >/dev/null 2>&1; sleep 0.8
$AB eval "(() => { const t = document.body.innerText; return JSON.stringify({ workspace: t.includes('My workspace'), settings: (t.match(/Settings/g)||[]).length>0, chatRail: t.includes('Open chat rail'), points: t.includes('Points & awards'), games: t.includes('Games arcade'), prefs: t.includes('Preferences'), demo: t.includes('Demo personas') }); })()"
$AB screenshot /home/z/my-project/download/qa-20-persona-menu.png >/dev/null 2>&1

echo "=== G2. company showcase tab (member) ==="
$AB open "$B/#/companies/co-02" >/dev/null 2>&1; sleep 1.2
$AB find text "Showcase" click >/dev/null 2>&1; sleep 0.8
$AB eval "(() => { const t = document.body.innerText; return JSON.stringify({ products: (t.match(/Rooftop Solar Kit|Hull Retrofit|Jubilee Day-Boat|Solar Feasibility/g)||[]).length, syncBtn: t.includes('Sync via API'), addBtn: t.includes('Add product'), lastSync: t.includes('last sync') }); })()"
$AB screenshot /home/z/my-project/download/qa-20-showcase.png >/dev/null 2>&1

echo "=== L. mobile menu (nested + settings + badges) ==="
$AB set viewport 390 844 >/dev/null 2>&1
$AB open "$B/#/events" >/dev/null 2>&1; sleep 1.2
$AB find role button click --name "Menu" >/dev/null 2>&1; sleep 0.8
$AB eval "(() => { const t = document.body.innerText; return JSON.stringify({ groups: t.includes('Network') && t.includes('Association'), settings: t.includes('Settings'), myAccount: t.includes('My account') }); })()"
$AB screenshot /home/z/my-project/download/qa-20-mobile-menu.png >/dev/null 2>&1
$AB set viewport 1440 900 >/dev/null 2>&1
echo "done"
