import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function parseEnvFile(content) {
  const values = {};
  for (const rawLine of String(content).split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    const name = line.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(name)) continue;
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[name] = value;
  }
  return values;
}

/** Load repository .env values without overriding explicitly exported values. */
export function loadEnvironment({ cwd = process.cwd(), environment = process.env } = {}) {
  const envPath = path.resolve(cwd, '.env');
  const fileValues = existsSync(envPath) ? parseEnvFile(readFileSync(envPath, 'utf8')) : {};
  return { ...fileValues, ...environment };
}
