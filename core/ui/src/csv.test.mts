import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCSV } from './csv.ts';

test('CSV preserves Unicode and escaping while neutralizing spreadsheet formulas', () => {
  assert.equal(buildCSV(['Name', 'Value'], [['বাংলা', '=SUM(1,2)'], ['"quoted"', null]]),
    '"Name","Value"\r\n"বাংলা","\'=SUM(1,2)"\r\n"""quoted""",""\r\n');
});
