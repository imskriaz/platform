import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function confinedBuildDirectory(value = 'dist') {
  if (typeof value !== 'string' || !/^(?:dist|\.web-[a-z0-9-]+)$/u.test(value)) {
    throw new Error('WEB_BUILD_DIR must be dist or a .web-* directory directly inside the web workspace.');
  }
  return value;
}

function artifactFiles(root, directory = root, result = {}) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Build artifacts must not contain symbolic links.');
    if (entry.isDirectory()) artifactFiles(root, file, result);
    else if (entry.isFile()) {
      const name = path.relative(root, file).replaceAll('\\', '/');
      if (name !== 'build.json') result[name] = createHash('sha256').update(readFileSync(file)).digest('hex');
    } else throw new Error('Build artifacts must contain only regular files and directories.');
  }
  return result;
}

function validClientManifest(root) {
  const manifest = JSON.parse(readFileSync(path.join(root, 'client', '.vite', 'manifest.json'), 'utf8'));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return false;
  const entries = Object.values(manifest);
  if (!entries.some((entry) => entry?.isEntry === true)) return false;
  const clientRoot = path.join(root, 'client');
  for (const entry of entries) {
    if (!entry || typeof entry.file !== 'string') return false;
    const files = [entry.file, ...(entry.css || []), ...(entry.assets || [])];
    for (const file of files) {
      if (typeof file !== 'string' || file.includes('\\') || path.isAbsolute(file) || file.split('/').some((part) => !part || part === '..' || part === '.')) return false;
      if (!lstatSync(path.join(clientRoot, file)).isFile()) return false;
    }
    for (const key of [...(entry.imports || []), ...(entry.dynamicImports || [])]) {
      if (typeof key !== 'string' || !Object.hasOwn(manifest, key)) return false;
    }
  }
  return true;
}

const requiredServerRuntimeFiles = Object.freeze([
  'server/index.mjs',
  'server/isolated-plugin-worker.mjs',
  'server/plugin-sql-policy.mjs',
  'server/plugin-command-identity.mjs',
]);

function validServerRuntime(root) {
  return requiredServerRuntimeFiles.every((file) => {
    try { return lstatSync(path.join(root, file)).isFile(); } catch { return false; }
  });
}

export function writeBuildIntegrity(root) {
  if (!validServerRuntime(root) || !validClientManifest(root)) {
    throw new Error('Production web build has incomplete server or client output.');
  }
  const files = artifactFiles(root);
  writeFileSync(path.join(root, 'build.json'), `${JSON.stringify({ version: 1, files }, null, 2)}\n`, 'utf8');
}

export function productionBuildIntegrity(root) {
  try {
    const record = JSON.parse(readFileSync(path.join(root, 'build.json'), 'utf8'));
    if (record?.version !== 1 || !record.files || typeof record.files !== 'object' || Array.isArray(record.files)) return false;
    if (!requiredServerRuntimeFiles.every((file) => Object.hasOwn(record.files, file)) || !validServerRuntime(root) || !validClientManifest(root)) return false;
    const actual = artifactFiles(root);
    const keys = Object.keys(actual);
    return keys.length === Object.keys(record.files).length
      && keys.every((file) => actual[file] === record.files[file]);
  } catch {
    return false;
  }
}
