#!/bin/bash
# 390/768/1440 overflow audit across all routes (new + existing) — signed in as member
cd /home/z/my-project
OVERFLOW=0
TOTAL=0

check_route() {
  local route="$1"
  TOTAL=$((TOTAL+1))
  agent-browser open "http://localhost:3000/#$route" > /dev/null 2>&1
  sleep 1.2
  local res=$(agent-browser eval "
    (() => {
      const doc = document.documentElement;
      const sw = Math.max(doc.scrollWidth, document.body.scrollWidth);
      const issues = [];
      if (sw > window.innerWidth + 1) issues.push('PAGE ' + sw);
      // deep element scan for anything wider than viewport
      const vw = window.innerWidth;
      const clippedByScroller = (el) => {
        let n = el.parentElement;
        while (n && n !== document.body) {
          const ov = getComputedStyle(n).overflowX;
          const canScroll = ov === 'auto' || ov === 'scroll' || ov === 'hidden';
          if (canScroll) {
            const r = n.getBoundingClientRect();
            if (r.right <= vw + 1 && r.width > 0) return true;
          }
          n = n.parentElement;
        }
        return false;
      };
      let worst = 0; let worstEl = '';
      document.querySelectorAll('main *, header *, footer *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && r.width < sw && !clippedByScroller(el)) {
          if (r.right - vw > worst) { worst = r.right - vw; worstEl = el.tagName + '.' + (el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : ''); }
        }
      });
      if (worst > 8) issues.push(worstEl + ' +' + Math.round(worst));
      return issues.length ? issues.join(' | ') : 'OK';
    })()
  " 2>/dev/null | tail -1)
  if [[ "$res" != *OK* ]]; then
    OVERFLOW=$((OVERFLOW+1))
    echo "✗ 390 $route → $res"
  fi
}

agent-browser set viewport 390 844 > /dev/null 2>&1

ROUTES=(
  "/" "/www" "/www/about" "/www/governing" "/www/engage" "/www/news" "/www/directory"
  "/www/results" "/www/contact" "/www/join" "/www/leaderboard" "/www/privacy"
  "/network" "/network/contacts" "/network/groups" "/network/groups/g-01"
  "/network/blood-bank" "/network/cv-bank"
  "/jobs" "/jobs/j-02" "/events" "/events/ev-2"
  "/articles" "/articles/ar-01" "/articles/new" "/articles/ar-01/edit"
  "/companies" "/companies/co-01"
  "/governance" "/governance/committee/cm-1"
  "/documents" "/shop" "/cart" "/mentorship"
  "/rewards" "/webmail" "/settings" "/support" "/saved"
  "/membership-card" "/card/m-009" "/onboarding" "/me" "/me?tab=payments" "/me?tab=jobs"
  "/notifications" "/messaging" "/search?q=amara"
  "/member/m-001" "/member/m-009" "/post/p-1" "/form/f-volunteer"
)
for r in "${ROUTES[@]}"; do check_route "$r"; done

echo "390px: $((TOTAL-OVERFLOW))/$TOTAL routes clean"
