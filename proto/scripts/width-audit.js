const { execSync } = require("child_process");
function sh(cmd) { try { return execSync(cmd, { encoding: "utf8", timeout: 30000 }); } catch (e) { return (e.stdout||"")+(e.stderr||""); } }
const routes = process.argv.slice(2);
for (const r of routes) {
  sh(`agent-browser eval "location.hash='#${r}';'nav'"`);
  sh("agent-browser wait 1500");
  const out = sh("agent-browser eval " + JSON.stringify("(()=>{const h=document.querySelector('header > div');const m=document.querySelector('main > div');if(!h||!m)return 'missing '+!!h+'/'+!!m;const hr=h.getBoundingClientRect();const mr=m.getBoundingClientRect();return 'headerL='+Math.round(hr.left)+' headerR='+Math.round(hr.right)+' contentL='+Math.round(mr.left)+' contentR='+Math.round(mr.right)+(Math.abs(hr.left-mr.left)>2||Math.abs(hr.right-mr.right)>2?' MISMATCH':' aligned')})()"));
  console.log(r.padEnd(22), out.split("\n").filter(l=>l.includes("aligned")||l.includes("MISMATCH")||l.includes("missing")).join("").trim());
}
