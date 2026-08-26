import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./PdfExportPreview.tsx', import.meta.url), 'utf8');

test('exports the same shared form schema through a print-ready PDF preview', () => {
  assert.match(source, /CoreSchemaForm/);
  assert.match(source, /printableSchema/);
  assert.match(source, /step: undefined/);
  assert.match(source, /window\.print\(\)/);
  assert.match(source, /Save as PDF/);
  assert.match(source, /defaultValueForField/);
  assert.match(source, /print:hidden/);
});
