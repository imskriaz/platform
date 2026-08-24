import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("DatabaseWorkspace.tsx", import.meta.url), "utf8");

test("keeps database diagnostics read-only and gives the mobile table chooser a stable row", () => {
  assert.match(source, /h-56 min-h-0 flex-col/u);
  assert.match(source, /md:h-auto/u);
  assert.doesNotMatch(source, /useExecutePlatformDatabaseQuery|DatabaseDialogs|SQL editor|Run query/u);
});
