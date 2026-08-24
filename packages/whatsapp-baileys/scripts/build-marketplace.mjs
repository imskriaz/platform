import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { ZipFile } from 'yazl';

const packageRoot = path.resolve(import.meta.dirname, '..');
const fixedTimestamp = new Date('1980-01-01T00:00:00.000Z');
const releaseEntries = Object.freeze([
  'alumnicommons.json',
  'server.mjs',
  'LICENSE',
  'THIRD_PARTY_NOTICES.txt',
]);

export async function buildReleaseArtifact(outputPath = path.join(packageRoot, 'dist', 'whatsapp-baileys-1.0.0.zip')) {
  const manifest = await canonicalManifest();
  const result = await build({
    absWorkingDir: packageRoot,
    entryPoints: ['src/registration.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    write: false,
    metafile: true,
    sourcemap: false,
    legalComments: 'none',
    treeShaking: true,
    charset: 'utf8',
    logLevel: 'warning',
  });
  const server = result.outputFiles[0]?.contents;
  if (!server || result.outputFiles.length !== 1) throw new Error('The server bundle was not produced as one file.');

  const license = await readFile(path.join(packageRoot, 'LICENSE'));
  const notices = Buffer.from(await thirdPartyNotices(result.metafile), 'utf8');
  const entries = new Map([
    ['alumnicommons.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')],
    ['server.mjs', Buffer.from(server)],
    ['LICENSE', license],
    ['THIRD_PARTY_NOTICES.txt', notices],
  ]);
  const content = await deterministicZip(entries);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, content, { flag: 'w', mode: 0o640 });
  return Object.freeze({
    outputPath,
    bytes: content.byteLength,
    sha256: createHash('sha256').update(content).digest('hex'),
    entries: releaseEntries,
  });
}

async function canonicalManifest() {
  const raw = JSON.parse(await readFile(path.join(packageRoot, 'alumnicommons.json'), 'utf8'));
  const expectedKeys = [
    'key', 'type', 'name', 'summary', 'version', 'hostApi',
    'allowedScopes', 'dependencies', 'serverEntry',
  ];
  if (JSON.stringify(Object.keys(raw)) !== JSON.stringify(expectedKeys)
    || raw.key !== 'whatsapp-baileys'
    || raw.type !== 'module'
    || raw.version !== '1.0.0'
    || raw.hostApi !== 1
    || raw.serverEntry !== 'server.mjs'
    || JSON.stringify(raw.allowedScopes) !== JSON.stringify(['platform', 'network'])
    || JSON.stringify(raw.dependencies) !== '[]') {
    throw new Error('The Marketplace manifest does not match the canonical release contract.');
  }
  return raw;
}

async function thirdPartyNotices(metafile) {
  const packages = new Map();
  for (const input of Object.keys(metafile.inputs)) {
    const absoluteInput = path.resolve(packageRoot, input);
    if (!absoluteInput.includes(`${path.sep}node_modules${path.sep}`)) continue;
    const dependency = await dependencyPackage(absoluteInput);
    if (!dependency || dependency.name.startsWith('@alumnicommons/')) continue;
    packages.set(`${dependency.name}@${dependency.version}`, dependency);
  }
  if (!packages.has('@whiskeysockets/baileys@7.0.0-rc.14')
    && !packages.has('@whiskeysockets/baileys@7.0.0-rc14')) {
    throw new Error('The pinned Baileys runtime was not included in the server bundle.');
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
      if (typeof packageJSON.name !== 'string' || typeof packageJSON.version !== 'string') {
        directory = path.dirname(directory);
        continue;
      }
      if (typeof packageJSON.license !== 'string' || !packageJSON.license.trim()) {
        throw new Error(`Bundled dependency ${packageJSON.name} has no declared license.`);
      }
      const licenseText = await dependencyLicense(directory, packageJSON);
      return {
        name: packageJSON.name,
        version: packageJSON.version,
        license: packageJSON.license,
        licenseText,
      };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    directory = path.dirname(directory);
  }
  throw new Error(`Bundled dependency ownership could not be resolved for ${inputPath}.`);
}

async function dependencyLicense(directory, packageJSON) {
  const entries = await readdir(directory);
  const candidate = entries
    .filter((name) => /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/iu.test(name))
    .sort((left, right) => left.localeCompare(right))[0];
  if (!candidate) {
    if (packageJSON.license === 'MIT' && typeof packageJSON.author === 'string' && packageJSON.author.trim()) {
      return mitLicense(packageJSON.author.trim());
    }
    throw new Error(`Bundled dependency ${packageJSON.name} has no license file or supported SPDX fallback.`);
  }
  const text = await readFile(path.join(directory, candidate), 'utf8');
  if (!text.trim()) throw new Error(`Bundled dependency at ${directory} has an empty license file.`);
  return text;
}

function mitLicense(author) {
  return `MIT License

Copyright (c) ${author}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
}

function deterministicZip(entries) {
  return new Promise((resolve, reject) => {
    const zip = new ZipFile();
    const chunks = [];
    zip.outputStream.on('data', (chunk) => chunks.push(chunk));
    zip.outputStream.on('error', reject);
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
    for (const name of releaseEntries) {
      const content = entries.get(name);
      if (!content) return reject(new Error(`Release entry ${name} is missing.`));
      zip.addBuffer(content, name, { mtime: fixedTimestamp, mode: 0o100644, compress: true });
    }
    zip.end();
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const outputPath = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  const artifact = await buildReleaseArtifact(outputPath);
  process.stdout.write(`${JSON.stringify(artifact)}\n`);
}
