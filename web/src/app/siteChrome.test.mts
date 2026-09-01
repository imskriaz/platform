import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const chromeURL = new URL("../components/SiteChrome.tsx", import.meta.url);
const contentURL = new URL("./content/page.tsx", import.meta.url);
const directoryURL = new URL("./directory/page.tsx", import.meta.url);
const homeURL = new URL("./page.tsx", import.meta.url);
const themeURL = new URL(
  "../../../themes/community/src/theme.tsx",
  import.meta.url,
);
const blockThemeURL = new URL(
  "../../../themes/community/src/block-theme.tsx",
  import.meta.url,
);
const extensionRegistryURL = new URL(
  "../extensions/registry.ts",
  import.meta.url,
);

test("uses one theme with explicit public and authenticated member surfaces", async () => {
  const [chrome, theme] = await Promise.all([
    readFile(chromeURL, "utf8"),
    readFile(themeURL, "utf8"),
  ]);

  assert.match(
    chrome,
    /session\.data\?\.authenticated[\s\S]*["']member["'][\s\S]*["']public["']/u,
  );
  assert.match(theme, /data-site-surface=\{surface\}/u);
  assert.match(theme, /props\.surface === ["']member["'][\s\S]*MemberHeader/u);
  assert.match(theme, /props\.surface === ["']member["'][\s\S]*MemberHome/u);
  assert.doesNotMatch(
    `${chrome}\n${theme}`,
    /site\.status|site\.siteName ===|site\.networkName ===/u,
  );
});

test("keeps member navigation compact, nested, and contribution driven", async () => {
  const [chrome, theme] = await Promise.all([
    readFile(chromeURL, "utf8"),
    readFile(themeURL, "utf8"),
  ]);

  const core = await readFile(
    new URL("../core/site-navigation.ts", import.meta.url),
    "utf8",
  );
  assert.match(core, /key: ["']core\.network\.notifications["']/u);
  assert.match(theme, /flattenNetworkItems/u);
  assert.match(chrome, /composeSiteNavigation/u);
  assert.match(chrome, /effectiveSiteExtensionRegistry\(siteExtensionRegistry, presentation\.data\?\.active_plugin_keys/u);
  assert.match(chrome, /extensionRegistry\.navigation\(surface\)/u);
  assert.doesNotMatch(core, /core\.network\.(people|posts)|href: ["']\/(content|directory)["']/u);
  assert.doesNotMatch(chrome, /function ContextSearch|Search posts|Search people/u);
  assert.doesNotMatch(
    `${theme}\n${core}`,
    /href: ["']\/(jobs|events|chats)["']/u,
  );
});

test("derives the Site switcher from accessible Site context", async () => {
  const chrome = await readFile(chromeURL, "utf8");

  assert.match(chrome, /useAccessibleNetworks/u);
  assert.match(chrome, /network\.sites\.map/u);
  assert.match(chrome, /candidate\.id === info\.data\?\.site_id/u);
  assert.match(chrome, /crossSiteLoginURL/u);
  assert.doesNotMatch(chrome, /network switcher/iu);
});

test("defers standalone content and directory routes", async () => {
  await assert.rejects(access(contentURL));
  await assert.rejects(access(directoryURL));
  const home = await readFile(homeURL, "utf8");
  assert.doesNotMatch(home, /href: ["']\/(content|directory)["']|href=["']\/(content|directory)["']/u);
});

test("delegates ordinary Site structure to the compiled Theme", async () => {
  const [chrome, home, theme] = await Promise.all([
    readFile(chromeURL, "utf8"),
    readFile(homeURL, "utf8"),
    readFile(themeURL, "utf8"),
  ]);

  assert.match(chrome, /<theme\.Header/u);
  assert.match(chrome, /<theme\.Footer/u);
  assert.match(
    chrome,
    /<SiteFormThemeProvider adapter=\{theme\.formAdapter\}/u,
  );
  assert.match(home, /<theme\.Home/u);
  assert.match(theme, /data-site-theme=\{communityThemeManifest\.key\}/u);
  assert.match(theme, /formAdapter: publicFormAdapter/u);
});

test("keeps extension rendering safe during SSR and aligns block and theme keys", async () => {
  const [chrome, manifest, blockTheme, extensions] = await Promise.all([
    readFile(chromeURL, "utf8"),
    readFile(
      new URL(
        "../../../themes/community/manifest.json",
        import.meta.url,
      ),
      "utf8",
    ),
    readFile(blockThemeURL, "utf8"),
    readFile(extensionRegistryURL, "utf8"),
  ]);

  assert.doesNotMatch(chrome, /window\.location\.pathname/u);
  assert.equal(JSON.parse(manifest).key, 'community');
  assert.match(blockTheme, /createBlockTheme\('community'/u);
  assert.match(blockTheme, /isSafeThemeUrl/u);
  assert.match(extensions, /forms\/\$\{encodeURIComponent\(formId\)\}/u);
});
