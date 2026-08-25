import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const packageDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(packageDirectory, 'tokens.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

const typeScript = `// Generated from tokens.json by scripts/generate-tokens.mjs. Do not edit.\nexport const tokens = ${JSON.stringify(manifest, null, 2)} as const;\n`;

const variables = [
  ['font-sans', manifest.typography.fontSans],
  ['font-mono', manifest.typography.fontMono],
  ...Object.entries(manifest.colors.teal).map(([key, value]) => [`teal-${key}`, value]),
  ['background', manifest.colors.semantic.background],
  ['surface', manifest.colors.semantic.surface],
  ['surface-2', manifest.colors.semantic.surface2],
  ['border', manifest.colors.semantic.border],
  ['border-strong', manifest.colors.semantic.borderStrong],
  ['text-primary', manifest.colors.semantic.textPrimary],
  ['text-secondary', manifest.colors.semantic.textSecondary],
  ['text-muted', manifest.colors.semantic.textMuted],
  ['accent', manifest.colors.semantic.accent],
  ['accent-hover', manifest.colors.semantic.accentHover],
  ['accent-subtle', manifest.colors.semantic.accentSubtle],
  ['destructive', manifest.colors.semantic.destructive],
  ['warning', manifest.colors.semantic.warning],
  ['success', manifest.colors.semantic.success],
];

const css = `/* Generated from tokens.json by scripts/generate-tokens.mjs. Do not edit. */\n:root {\n${variables
  .map(([name, value]) => `  --${name}: ${value};`)
  .join('\n')}\n}\n`;

const outputs = [
  [path.join(packageDirectory, 'tokens.ts'), typeScript],
  [path.join(packageDirectory, 'tokens.css'), css],
];

if (process.argv.includes('--check')) {
  const drifted = [];
  for (const [outputPath, expected] of outputs) {
    const actual = await readFile(outputPath, 'utf8').catch(() => '');
    if (actual !== expected) drifted.push(path.basename(outputPath));
  }
  if (drifted.length > 0) {
    throw new Error(`Generated AlumniCommons theme tokens are out of date: ${drifted.join(', ')}`);
  }
} else {
  await Promise.all(outputs.map(([outputPath, content]) => writeFile(outputPath, content, 'utf8')));
}
