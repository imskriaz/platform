#!/usr/bin/env node
/* Playwright fallback for mobile_audit.sh. Keep this dependency-free locally:
   it loads the package shipped with the globally installed Playwright CLI. */

const path = require("node:path");

const [globalModules, baseUrl, widthRaw, heightRaw, waitRaw, persona, ...routes] = process.argv.slice(2);
if (!globalModules || !baseUrl || routes.length === 0) {
  console.error("Usage: mobile_audit_runner.cjs GLOBAL_MODULES BASE_URL WIDTH HEIGHT WAIT_MS ROUTE...");
  process.exit(2);
}

const moduleRoot = globalModules === "auto"
  ? path.join(process.env.APPDATA || "", "npm", "node_modules")
  : globalModules;
const { chromium } = require(path.join(moduleRoot, "playwright"));
const width = Number(widthRaw) || 390;
const height = Number(heightRaw) || 844;
const waitMs = Number(waitRaw) || 700;

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  let overflow = 0;
  let missingMain = 0;
  let httpFailures = 0;

  // Hash routing is entirely client-side: load the document once, then move
  // between fragments so null navigation responses are not misreported as 0.
  let baseStatus = 0;
  try {
    const response = await page.goto(baseUrl.split("#")[0], { waitUntil: "domcontentloaded", timeout: 20000 });
    baseStatus = response?.status() ?? 0;
    await page.waitForTimeout(2200);
    if (persona !== "visitor") {
      await page.goto(`${baseUrl.split("#")[0]}#/login`, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForTimeout(2600);
      const memberButton = page.getByRole("button", { name: "Enter as member" });
      if (await memberButton.count()) {
        await memberButton.click();
        await page.waitForTimeout(500);
      } else {
        console.error("# persona: member quick-access control was not found; continuing as visitor");
      }
    }
  } catch (error) {
    console.error(`# base: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  }

  console.log("route,http,scrollW,viewport,mainChildren,mainHeightPx,status");
  for (const route of routes) {
    const http = baseStatus;
    let metrics = { scrollW: 0, viewport: width, kids: 0, height: 0, hasMain: 0 };
    try {
      await page.evaluate((nextHash) => { window.location.hash = nextHash; }, route);
      await page.waitForTimeout(waitMs);
      metrics = await page.evaluate(() => {
        const root = document.documentElement;
        const main = document.querySelector("main");
        const inner = main ? (main.firstElementChild || main) : null;
        const rect = inner?.getBoundingClientRect();
        return {
          scrollW: Math.max(root?.scrollWidth ?? 0, document.body?.scrollWidth ?? 0),
          viewport: window.innerWidth,
          kids: inner ? inner.querySelectorAll(":scope > *, :scope > div > *").length : 0,
          height: rect ? Math.max(0, Math.round(rect.height)) : 0,
          hasMain: main ? 1 : 0,
        };
      });
    } catch (error) {
      console.error(`# ${route}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }

    if (http < 200 || http >= 400) httpFailures += 1;
    if (metrics.scrollW > metrics.viewport + 1) overflow += 1;
    if (!metrics.hasMain) missingMain += 1;
    console.log(`${route},${http},${metrics.scrollW},${metrics.viewport},${metrics.kids},${metrics.height},${metrics.hasMain}`);
  }

  console.log("----");
  console.log(`viewport: ${width}x${height}; routes: ${routes.length}`);
  console.log(`overflow: ${overflow}; missing_main: ${missingMain}; http_failures: ${httpFailures}`);
  await browser.close();
  process.exitCode = overflow || missingMain || httpFailures ? 1 : 0;
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
