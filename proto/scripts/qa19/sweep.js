const { execSync } = require("child_process");
const BASE = "http://localhost:3000/#";
const routes = [
  // legacy URLs must land on the merged page (final hash after redirect)
  ["/network", "/directory"], ["/association", "/governance"], ["/settings", "/me?tab=settings"],
  ["/settings?tab=notifications", "/me?tab=settings&sec=notifications"], ["/saved", "/me?tab=saved"],
  ["/membership-card", "/me?tab=id"], ["/games", "/rewards?tab=play"], ["/cart", "/shop?cart=1"],
  // consolidated pages render
  ["/directory", null], ["/governance", null], ["/me?tab=profile", null], ["/me?tab=saved", null],
  ["/me?tab=settings", null], ["/me?tab=id", null], ["/me?tab=activity", null], ["/me?tab=payments", null],
  ["/me?tab=jobs", null], ["/me?tab=membership", null], ["/rewards", null], ["/rewards?tab=play", null],
  ["/rewards?tab=ledger", null], ["/rewards?tab=redeem", null], ["/shop", null], ["/shop?cart=1", null],
  ["/network/contacts", null], ["/network/groups", null], ["/network/cv-bank", null], ["/network/blood-bank", null],
  ["/jobs", null], ["/events", null], ["/articles", null], ["/companies", null], ["/courses", null],
  ["/documents", null], ["/mentorship", null], ["/support", null], ["/webmail", null], ["/assistant", null],
  ["/messaging", null], ["/topics", null], ["/notifications", null], ["/onboarding", null], ["/", null],
];
(async () => {
  let fails = 0;
  for (const [route, expect] of routes) {
    const url = BASE + route;
    const script = `const b = await ms.createPage({viewport:{width:1280,height:900}});
      await b.goto("${url}"); await b.wait(1400);
      const r = await b.eval(() => ({ hash: location.hash.slice(1), title: document.title, err: window.__errs || 0 }));
      const errs = await b.consoleErrors();
      console.log(JSON.stringify({ r, errs: errs.length }));
      await b.close();`;
    try {
      const out = execSync(`agent-browser run -s '${script.replace(/'/g, "'\\''")}'`, { encoding: "utf8", timeout: 60000 });
      const line = out.trim().split("\n").find((l) => l.startsWith("{"));
      const { r, errs } = JSON.parse(line);
      const okHash = expect ? r.hash === expect : true;
      const ok = okHash && errs === 0;
      if (!ok) fails++;
      console.log(`${ok ? "PASS" : "FAIL"} ${route}${expect ? " → " + r.hash : ""} title="${r.title}" errs=${errs}`);
    } catch (e) {
      fails++;
      console.log(`FAIL ${route} THREW ${String(e).slice(0, 120)}`);
    }
  }
  console.log(`\n${routes.length - fails}/${routes.length} clean`);
})();
