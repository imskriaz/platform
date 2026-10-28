import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("DatabaseWorkspace.tsx", import.meta.url), "utf8");
const gridSource = readFileSync(new URL("DatabaseDataGrid.tsx", import.meta.url), "utf8");

test("keeps database diagnostics read-only and gives the mobile table chooser a stable row", () => {
  assert.match(source, /h-56 min-h-0 flex-col/u);
  assert.match(source, /md:h-auto/u);
  assert.match(source, /grid shrink-0 md:min-h-0 md:flex-1 md:shrink/u);
  assert.doesNotMatch(source, /useExecutePlatformDatabaseQuery|DatabaseDialogs|SQL editor|Run query/u);
  assert.match(source, /Counts and row-level security cover tables readable by the runtime role\./u);
});

test("reuses shared sorting and selection for the database grid", () => {
  assert.match(gridSource, /type AdminListSort/u);
  assert.match(gridSource, /sortable: true/u);
  assert.match(gridSource, /sort=\{sort\}/u);
  assert.match(gridSource, /onSortChange=\{setSort\}/u);
  assert.match(gridSource, /selection=\{\{/u);
  assert.match(gridSource, /headerAddon: filtersOpen/u);
  assert.doesNotMatch(gridSource, /function SortMark/u);
  assert.doesNotMatch(gridSource, /key: "selection"/u);
});
