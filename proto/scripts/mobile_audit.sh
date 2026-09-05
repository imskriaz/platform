#!/usr/bin/env bash
# Mobile responsive audit for the prototype app.
#
# QA-only: this script does not modify application source or data. It uses
# agent-browser to visit each route at a 390x844 viewport and reports page
# overflow plus whether a populated <main> is present.
#
# Defaults to http://localhost:3005/# so it matches the requested dev port.
# Override with --url/--port or MOBILE_AUDIT_URL/MOBILE_AUDIT_PORT.

set -uo pipefail

VIEWPORT_WIDTH="${MOBILE_AUDIT_WIDTH:-390}"
VIEWPORT_HEIGHT="${MOBILE_AUDIT_HEIGHT:-844}"
PORT="${MOBILE_AUDIT_PORT:-3005}"
BASE_URL="${MOBILE_AUDIT_URL:-http://localhost:${PORT}}"
WAIT_MS="${MOBILE_AUDIT_WAIT_MS:-700}"
PERSONA="${MOBILE_AUDIT_PERSONA:-member}"

ROUTES=(
  "/"
  "/network"
  "/network/contacts"
  "/network/groups"
  "/network/blood-bank"
  "/jobs"
  "/jobs/j-001"
  "/events"
  "/events/ev-1"
  "/companies"
  "/companies/c-001"
  "/articles"
  "/articles/a-1"
  "/governance"
  "/governance/committee/cm-1"
  "/governance/election/el-1"
  "/governance/poll/p-1"
  "/fundraising"
  "/fundraising/fr-1"
  "/finance"
  "/me"
  "/me?tab=payments"
  "/membership-card"
  "/rewards"
  "/games"
  "/games/gm-1"
  "/courses"
  "/mentorship"
  "/documents"
  "/shop"
  "/cart"
  "/messaging"
  "/notifications"
  "/settings"
  "/support"
  "/assistant"
  "/webmail"
  "/www"
  "/www/about"
  "/www/insights"
  "/www/join"
  "/www/news"
  "/www/directory"
)

usage() {
  cat <<'EOF'
Usage: scripts/mobile_audit.sh [options]

Audit prototype routes at a mobile viewport using agent-browser.

Options:
  --url URL       Base URL (default: http://localhost:3005)
  --port PORT     Set localhost port (default: 3005; ignored with --url)
  --width PX      Viewport width (default: 390)
  --height PX     Viewport height (default: 844)
  --wait MS       Wait after navigation (default: 700)
  --persona NAME  member or visitor (default: member)
  -h, --help      Show this help

Environment equivalents: MOBILE_AUDIT_URL, MOBILE_AUDIT_PORT,
MOBILE_AUDIT_WIDTH, MOBILE_AUDIT_HEIGHT, MOBILE_AUDIT_WAIT_MS,
MOBILE_AUDIT_PERSONA.
EOF
}

while (($#)); do
  case "$1" in
    --url)
      [[ $# -ge 2 ]] || { echo "--url requires a value" >&2; exit 2; }
      BASE_URL="$2"; shift 2 ;;
    --port)
      [[ $# -ge 2 ]] || { echo "--port requires a value" >&2; exit 2; }
      PORT="$2"; BASE_URL="http://localhost:${PORT}"; shift 2 ;;
    --width)
      [[ $# -ge 2 ]] || { echo "--width requires a value" >&2; exit 2; }
      VIEWPORT_WIDTH="$2"; shift 2 ;;
    --height)
      [[ $# -ge 2 ]] || { echo "--height requires a value" >&2; exit 2; }
      VIEWPORT_HEIGHT="$2"; shift 2 ;;
    --wait)
      [[ $# -ge 2 ]] || { echo "--wait requires a value" >&2; exit 2; }
      WAIT_MS="$2"; shift 2 ;;
    --persona)
      [[ $# -ge 2 ]] || { echo "--persona requires a value" >&2; exit 2; }
      PERSONA="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# agent-browser's hash routes must be appended after the fragment marker. If a
# caller supplied one, retain it; otherwise add the marker here.
case "$BASE_URL" in
  *\#) ;;
  *\#*) BASE_URL="${BASE_URL}&" ;;
  *) BASE_URL="${BASE_URL}/#" ;;
esac

if ! command -v agent-browser >/dev/null 2>&1; then
  # AGENTS.md allows the globally installed Playwright CLI as the local UI
  # fallback. The small runner keeps the same measurements as agent-browser.
  RUNNER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/mobile_audit_runner.cjs"
  NODE_BIN="$(command -v node 2>/dev/null || command -v node.exe 2>/dev/null || true)"
  RUNNER_ARG="$RUNNER"
  if [[ "$NODE_BIN" == *.exe ]] && command -v wslpath >/dev/null 2>&1; then
    RUNNER_ARG="$(wslpath -w "$RUNNER")"
  fi
  if command -v playwright >/dev/null 2>&1 && [[ -n "$NODE_BIN" && -f "$RUNNER" ]]; then
    "$NODE_BIN" "$RUNNER_ARG" auto "$BASE_URL" "$VIEWPORT_WIDTH" "$VIEWPORT_HEIGHT" "$WAIT_MS" "$PERSONA" "${ROUTES[@]}"
    exit $?
  fi
  echo "ERROR: neither agent-browser nor the global Playwright package is available." >&2
  echo "Start the app on port ${PORT} or pass --url URL, then rerun this audit." >&2
  exit 127
fi

agent-browser set viewport "$VIEWPORT_WIDTH" "$VIEWPORT_HEIGHT" >/dev/null 2>&1 || {
  echo "ERROR: unable to set agent-browser viewport ${VIEWPORT_WIDTH}x${VIEWPORT_HEIGHT}." >&2
  exit 1
}

echo "route,http,scrollW,viewport,mainChildren,mainHeightPx,status"
OVERFLOW=0
MISSING_MAIN=0
HTTP_FAILURES=0

for route in "${ROUTES[@]}"; do
  target="${BASE_URL}${route}"
  # curl ignores the hash but still verifies that the app server responds.
  http="$(curl -L --max-time 10 -s -o /dev/null -w '%{http_code}' "${target}" 2>/dev/null || echo 000)"
  agent-browser open "$target" >/dev/null 2>&1 || true
  agent-browser wait "$WAIT_MS" >/dev/null 2>&1 || true

  result="$(agent-browser eval "(() => {
    const root = document.documentElement;
    const main = document.querySelector('main');
    const inner = main ? (main.firstElementChild || main) : null;
    const rect = inner ? inner.getBoundingClientRect() : null;
    const scrollW = Math.max(root ? root.scrollWidth : 0, document.body ? document.body.scrollWidth : 0);
    const kids = inner ? inner.querySelectorAll(':scope > *, :scope > div > *').length : 0;
    const h = rect ? Math.max(0, Math.round(rect.height)) : 0;
    return [scrollW, window.innerWidth, kids, h, main ? 1 : 0].join('|');
  })()" 2>/dev/null | tail -1)"

  IFS='|' read -r scroll_w viewport kids height has_main <<< "$result"
  [[ "$scroll_w" =~ ^[0-9]+$ ]] || scroll_w=0
  [[ "$viewport" =~ ^[0-9]+$ ]] || viewport="$VIEWPORT_WIDTH"
  [[ "$kids" =~ ^[0-9]+$ ]] || kids=0
  [[ "$height" =~ ^[0-9]+$ ]] || height=0
  [[ "$has_main" == 1 ]] || has_main=0
  [[ "$http" =~ ^2 ]] || HTTP_FAILURES=$((HTTP_FAILURES + 1))
  if ((scroll_w > viewport + 1)); then OVERFLOW=$((OVERFLOW + 1)); fi
  if ((has_main == 0)); then MISSING_MAIN=$((MISSING_MAIN + 1)); fi
  echo "${route},${http},${scroll_w},${viewport},${kids},${height},${has_main}"
done

echo "----"
echo "viewport: ${VIEWPORT_WIDTH}x${VIEWPORT_HEIGHT}; routes: ${#ROUTES[@]}"
echo "overflow: ${OVERFLOW}; missing_main: ${MISSING_MAIN}; http_failures: ${HTTP_FAILURES}"

if ((OVERFLOW > 0 || MISSING_MAIN > 0 || HTTP_FAILURES > 0)); then
  exit 1
fi
exit 0
