import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { fieldSettingPaths, fieldTypes, fieldRenderTypes } from '../../field/src/types.ts';

// Inspect a pinned published artifact; never execute upstream code or install it.
const version = '5.7.0';
const integrity = 'sha512-sxusF0wDj+Kh21nmFrvaenNFEb+f/13zu4q1yE7BdtqWmovenuj8M3OQO55I8F/l63BIIJr5WWBQ+fR/SYJgYg==';
const output = new URL('../../../output/builder-evaluation/formio/', import.meta.url);
const archive = new URL(`js-${version}.tgz`, output);
const maximumArchiveBytes = 16 * 1024 * 1024;

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000), redirect: 'error' });
  if (!response.ok || Number(response.headers.get('content-length')) > maximumArchiveBytes) throw new Error('Artifact download refused');
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > maximumArchiveBytes) { await response.body.cancel().catch(() => {}); throw new Error('Artifact size limit exceeded'); }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

await mkdir(output, { recursive: true });
let bytes;
let reused = true;
try { bytes = await readFile(archive); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
  reused = false;
  bytes = await download(`https://registry.npmjs.org/@formio/js/-/js-${version}.tgz`);
}
assert.ok(bytes.length > 0 && bytes.length <= maximumArchiveBytes);
assert.equal(`sha512-${createHash('sha512').update(bytes).digest('base64')}`, integrity, 'Published artifact integrity changed');
if (!reused) await writeFile(archive, bytes, { flag: 'wx' });

function source(member) {
  assert.match(member, /^package\/[a-zA-Z0-9_./-]+$/u);
  assert.ok(!member.split('/').includes('..'));
  const result = spawnSync('tar', ['-xOf', fileURLToPath(archive), member], { encoding: 'utf8', timeout: 10_000, maxBuffer: 3 * 1024 * 1024, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error(`Could not inspect ${member}: ${result.error?.message ?? result.stderr}`);
  return result.stdout;
}
const manifest = JSON.parse(source('package/package.json'));
assert.equal(manifest.version, version);
assert.equal(manifest.license, 'MIT');
assert.match(source('package/LICENSE.txt'), /The MIT License/u);
const files = {
  display: 'package/lib/cjs/components/_classes/component/editForm/Component.edit.display.js',
  validation: 'package/lib/cjs/components/_classes/component/editForm/Component.edit.validation.js',
  input: 'package/lib/cjs/components/textfield/editForm/TextField.edit.display.js',
  logic: 'package/lib/cjs/components/_classes/component/editForm/Component.edit.logic.js',
  select: 'package/lib/cjs/components/select/editForm/Select.edit.data.js',
  builder: 'package/lib/cjs/WebformBuilder.js',
  file: 'package/lib/cjs/components/file/File.js',
};
const sources = Object.fromEntries(Object.entries(files).map(([name, member]) => [name, source(member)]));
const evidence = (name, marker) => {
  const lines = sources[name].split('\n');
  const line = lines.findIndex((text) => text.includes(marker));
  assert.ok(line >= 0, `Expected published source evidence: ${name} ${marker}`);
  return { member: files[name], line: line + 1, marker };
};
const nativeSettings = new Map([
  ['general.label', ['display', "key: 'label'"]],
  ['general.description', ['display', "key: 'description'"]],
  ['general.placeholder', ['display', "key: 'placeholder'"]],
  ['general.label_visibility', ['display', "key: 'hideLabel'"]],
  ['input.required', ['validation', "key: 'validate.required'"]],
  ['input.mask', ['input', "key: 'inputMask'"]],
  ['display.visible', ['display', "key: 'hidden'"]],
]);
for (const path of nativeSettings.keys()) assert.ok(fieldSettingPaths.includes(path));
const settings = fieldSettingPaths.map((path) => ({
  path,
  classification: nativeSettings.has(path) ? 'native-control-with-host-restrictions' : 'custom-control-or-contract-mapping-required',
  evidence: nativeSettings.has(path) ? evidence(...nativeSettings.get(path)) : null,
}));
const scriptOptions = ['javascript', 'value', 'schemaDefinition', 'customAction'].map((key) => evidence('logic', `key: '${key}'`));
const providerOptions = ['data.resource', 'data.custom', 'dataSrc'].map((key) => evidence('select', `key: '${key}'`));
const fullBundle = source('package/dist/formio.full.min.js');
const report = {
  candidate: `${manifest.name}@${version}`, license: manifest.license, integrity, archiveBytes: bytes.length,
  reusedArchive: reused, directDependencies: Object.keys(manifest.dependencies).sort(),
  fullBundleBytes: Buffer.byteLength(fullBundle), fullBundleGzipBytes: gzipSync(fullBundle).length,
  coreFieldTypes: [...fieldTypes], coreRenderTypes: [...fieldRenderTypes],
  settingCoverage: { total: settings.length, nativeControls: nativeSettings.size, customMappings: settings.length - nativeSettings.size, settings },
  existingKeyboardSupport: evidence('builder', "'keyboardBuilder', false"),
  existingPointerLibrary: evidence('builder', 'require("dragula")'),
  customWork: [
    'Map pages/groups and nested field/group repeats with stable IDs, sort order and bounded occurrence paths.',
    'Translate all/any Core conditions and fourteen operators into safe JSON logic; replace raw editor with typed rule/action controls.',
    'Keep input.read_only separate from disabled submission semantics and implement edit locks, moderation, redaction and inherited override mode.',
    'Replace URL/resource/custom data controls with Core approved providers, delegate/default/suggestion mappings and bounded cancellation.',
    'Replace provider file options with private opaque attachment IDs; prohibit bytes/provider URLs in authored definitions.',
    'Constrain HTML descriptions/CSS/scripts and integrate Site tokens, catalog copy and authored translation identities.',
    'Preserve all Forms, Profile and Post Fields options; no parallel Form.io definition persistence.',
  ],
  unsafeAuthoringOptionsToRemove: [...scriptOptions, ...providerOptions, evidence('display', "key: 'customClass'"), evidence('display', "as: 'html'")],
  privateFileProviderEvidence: evidence('file', 'this.component.storage'),
  selection: 'retain-shared-field-schema-builder',
  basis: `${nativeSettings.size} of ${settings.length} conditional setting paths have identifiable native controls; ${settings.length - nativeSettings.size} require host mapping/custom controls. Broad host contract work remains even with native controls. Required free accessibility module is not established by this source review. No measured reduction in complete authoring work supports replacing all shared consumers.`,
  limits: ['Source feasibility only; no Form.io runtime accessibility, bundle integration, server round-trip or authoring-speed measurement.', 'Published full bundle measurements are artifact size, not actual tree-shaken production cost.', 'JSON logic can express many Core conditions; absence of native typed Core authoring UI is a mapping cost, not an impossibility claim.'],
};
await writeFile(new URL('report.json', output), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ candidate: report.candidate, nativeSettings: nativeSettings.size, totalSettings: settings.length, directDependencies: report.directDependencies.length, archiveBytes: bytes.length, fullBundleGzipBytes: report.fullBundleGzipBytes, selection: report.selection, reusedArchive: reused })}\n`);
