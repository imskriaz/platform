const { execSync } = require("child_process");
function sh(cmd) { try { return execSync(cmd, { encoding: "utf8", timeout: 30000 }); } catch (e) { return (e.stdout||"") + (e.stderr||""); } }
const oneLiner = "(()=>{const f=Array.from(document.querySelectorAll('a[href],button:not([disabled]),input,select,textarea')).filter(el=>el.offsetParent!==null);const r=[];for(let i=0;i<Math.min(12,f.length);i++){const el=f[i];el.focus();const st=getComputedStyle(el);r.push(i+':'+(el.getAttribute('aria-label')||el.textContent.trim().slice(0,16))+'|out='+st.outlineStyle+' '+st.outlineWidth+'|sh='+(st.boxShadow!=='none'?'Y':'N'))}return r.join(' // ')})()";
const out = sh("agent-browser eval " + JSON.stringify(oneLiner));
console.log(out);
