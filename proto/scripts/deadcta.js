const routes = process.argv.slice(2);
const { execSync } = require("child_process");
function sh(cmd) {
  try { return execSync(cmd, { encoding: "utf8", timeout: 30000 }); } catch (e) { return (e.stdout || "") + (e.stderr || ""); }
}
for (const r of routes) {
  sh(`agent-browser eval "location.hash='#${r}';'nav'"`);
  sh("agent-browser wait 1500");
  const res = sh(`agent-browser eval "(() => {
const bad = [];
document.querySelectorAll('button, a[href], [role=button]').forEach(el => {
  if (el.offsetParent === null && el.closest('[hidden], dialog, [data-popover]') === null) return;
  const tag = el.tagName;
  const txt = (el.innerText || el.getAttribute('aria-label') || '').trim();
  if (tag === 'A' && !el.getAttribute('href')) bad.push('anchor-no-href: ' + txt.slice(0,40));
  if (tag === 'BUTTON' && !txt) bad.push('button-no-label: ' + el.outerHTML.slice(0,80));
});
return JSON.stringify(bad.slice(0,10));
})()"
`);
  console.log(`--- ${r} ---`);
  console.log(res.split("\n").filter(l => l.includes("[") || l.includes("no-")).join("\n") || "clean");
}
