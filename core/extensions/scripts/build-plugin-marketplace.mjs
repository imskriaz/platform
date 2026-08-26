import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { ZipFile } from 'yazl';
import { validateExtensionIdentity } from '../src/manifest.ts';

const fixedTimestamp = new Date('1980-01-01T00:00:00.000Z');
const releaseEntries = Object.freeze(['manifest.json', 'server.mjs', 'LICENSE', 'THIRD_PARTY_NOTICES.txt']);

export async function buildPluginReleaseArtifact(options) {
  if (!options || typeof options.packageRoot !== 'string' || !options.packageRoot.trim()) throw new TypeError('A Plugin packageRoot is required.');
  const packageRoot = path.resolve(options.packageRoot);
  const outputPath = path.resolve(options.outputPath ?? path.join(packageRoot, 'dist', 'marketplace-plugin.zip'));
  const entryPoint = options.entryPoint ?? 'src/registration.ts';
  const entryPath = path.resolve(packageRoot, entryPoint);
  if (!entryPath.startsWith(`${packageRoot}${path.sep}`)) throw new Error('The Plugin entry point must remain inside its package root.');
  const manifest = await canonicalManifest(packageRoot);
  const result = await build({ absWorkingDir: packageRoot, entryPoints: [entryPath], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false, metafile: true, sourcemap: false, legalComments: 'none', treeShaking: true, charset: 'utf8', logLevel: 'warning' });
  const server = result.outputFiles[0]?.contents;
  if (!server || result.outputFiles.length !== 1) throw new Error('The Plugin server bundle was not produced as one file.');
  const entries = new Map([
    ['manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')],
    ['server.mjs', Buffer.from(server)],
    ['LICENSE', await readFile(path.join(packageRoot, 'LICENSE'))],
    ['THIRD_PARTY_NOTICES.txt', Buffer.from(await thirdPartyNotices(packageRoot, result.metafile), 'utf8')],
  ]);
  const content = await deterministicZip(entries);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, content, { flag: 'w', mode: 0o640 });
  return Object.freeze({ outputPath, bytes: content.byteLength, sha256: createHash('sha256').update(content).digest('hex'), entries: releaseEntries });
}

async function canonicalManifest(packageRoot) {
  const raw = JSON.parse(await readFile(path.join(packageRoot, 'manifest.json'), 'utf8'));
  const expectedKeys = ['key', 'name', 'summary', 'version', 'hostApi', 'allowedScopes', 'dependencies', 'serverEntry'];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || JSON.stringify(Object.keys(raw)) !== JSON.stringify(expectedKeys) || raw.serverEntry !== 'server.mjs') throw new Error('The Plugin Marketplace manifest is invalid.');
  validateExtensionIdentity(raw, 'Plugin');
  return raw;
}

async function thirdPartyNotices(packageRoot, metafile) {
  const packages = new Map();
  for (const input of Object.keys(metafile.inputs)) {
    const absoluteInput = path.resolve(packageRoot, input);
    if (!absoluteInput.includes(`${path.sep}node_modules${path.sep}`)) continue;
    const dependency = await dependencyPackage(absoluteInput);
    if (!dependency || dependency.name.startsWith('@alumnicommons/')) continue;
    packages.set(`${dependency.name}@${dependency.version}`, dependency);
  }
  const sections = ['THIRD-PARTY NOTICES', '', 'This file lists every third-party package bundled into server.mjs.', ''];
  for (const key of [...packages.keys()].sort((left, right) => left.localeCompare(right))) {
    const dependency = packages.get(key);
    sections.push('='.repeat(78), key, `Declared license: ${dependency.license}`, '', dependency.licenseText.trim(), '');
  }
  return `${sections.join('\n').trimEnd()}\n`;
}

async function dependencyPackage(inputPath) {
  let directory = path.dirname(inputPath);
  const root = path.parse(directory).root;
  while (directory !== root) {
    try {
      const packageJSON = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
      if (typeof packageJSON.name !== 'string' || typeof packageJSON.version !== 'string') { directory = path.dirname(directory); continue; }
      if (typeof packageJSON.license !== 'string' || !packageJSON.license.trim()) throw new Error(`Bundled dependency ${packageJSON.name} has no declared license.`);
      return { name: packageJSON.name, version: packageJSON.version, license: packageJSON.license, licenseText: await dependencyLicense(directory, packageJSON) };
    } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    directory = path.dirname(directory);
  }
  throw new Error(`Bundled dependency ownership could not be resolved for ${inputPath}.`);
}
async function dependencyLicense(directory, packageJSON) {
  const candidate = (await readdir(directory)).filter((name) => /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/iu.test(name)).sort((left, right) => left.localeCompare(right))[0];
  if (!candidate) { if (packageJSON.license === 'MIT' && typeof packageJSON.author === 'string' && packageJSON.author.trim()) return mitLicense(packageJSON.author.trim()); throw new Error(`Bundled dependency ${packageJSON.name} has no license file or supported SPDX fallback.`); }
  const text = await readFile(path.join(directory, candidate), 'utf8');
  if (!text.trim()) throw new Error(`Bundled dependency at ${directory} has an empty license file.`);
  return text;
}
function mitLicense(author) { return `MIT License\n\nCopyright (c) ${author}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.`; }
function deterministicZip(entries) { return new Promise((resolve, reject) => { const zip = new ZipFile(); const chunks = []; zip.outputStream.on('data', (chunk) => chunks.push(chunk)); zip.outputStream.on('error', reject); zip.outputStream.on('end', () => resolve(Buffer.concat(chunks))); for (const name of releaseEntries) { const content = entries.get(name); if (!content) return reject(new Error(`Release entry ${name} is missing.`)); zip.addBuffer(content, name, { mtime: fixedTimestamp, mode: 0o100644, compress: true }); } zip.end(); }); }

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const values = new Map();
  for (let index = 2; index < process.argv.length; index += 1) { const key = process.argv[index]; if (!key?.startsWith('--') || !process.argv[index + 1] || process.argv[index + 1].startsWith('--')) throw new Error('Expected --root, --output, or --entry followed by a value.'); values.set(key.slice(2), process.argv[++index]); }
  const artifact = await buildPluginReleaseArtifact({ packageRoot: values.get('root') ?? '.', outputPath: values.get('output'), entryPoint: values.get('entry') });
  process.stdout.write(`${JSON.stringify(artifact)}\n`);
}
