import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const values = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  if (key === '--check') { values.set('check', 'true'); continue; }
  if (!key?.startsWith('--') || !process.argv[index + 1] || process.argv[index + 1].startsWith('--')) throw new Error('Expected a value after each token generator option.');
  values.set(key.slice(2), process.argv[++index]);
}
const inputPath = required('input');
const typeScriptPath = required('typescript');
const cssPath = required('css');
const manifest = JSON.parse(await readFile(inputPath, 'utf8'));
const typeScript = `// Generated from tokens.json by Core UI. Do not edit.\nexport const tokens = ${JSON.stringify(manifest, null, 2)} as const;\n`;
const variables = [['font-sans', manifest.typography.fontSans], ['font-mono', manifest.typography.fontMono], ...Object.entries(manifest.colors.teal).map(([key, value]) => [`teal-${key}`, value]), ...Object.entries(manifest.colors.semantic).map(([key, value]) => [toCssName(key), value])];
if (variables.some(([, value]) => typeof value !== 'string' || !value.trim())) throw new Error('Theme token values must be non-empty strings.');
const css = `/* Generated from tokens.json by Core UI. Do not edit. */\n:root {\n${variables.map(([name, value]) => `  --${name}: ${value};`).join('\n')}\n}\n`;
const outputs = [[typeScriptPath, typeScript], [cssPath, css]];
if (values.get('check') === 'true') {
  const drifted = [];
  for (const [file, expected] of outputs) if ((await readFile(file, 'utf8').catch(() => '')) !== expected) drifted.push(path.basename(file));
  if (drifted.length) throw new Error(`Generated Theme tokens are out of date: ${drifted.join(', ')}`);
} else await Promise.all(outputs.map(([file, content]) => writeFile(file, content, 'utf8')));
function required(name) { const value = values.get(name); if (!value) throw new Error(`--${name} is required.`); return path.resolve(value); }
function toCssName(value) { return value.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`).replace(/([a-z])([0-9])/gu, '$1-$2'); }
