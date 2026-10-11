import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readdir, realpath, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';

export const scaffoldMarker = '.platform-scaffold.json';
const recoveryLock = '.platform-scaffold-recovery';
const maximumBytes = 512 * 1024;
const maximumFiles = 64;

export function scaffoldPlan(files) {
  if (!(files instanceof Map) || files.size < 1 || files.size > maximumFiles) throw new TypeError('Scaffold file count is invalid.');
  let bytes = 0;
  const entries = [...files].map(([name, value]) => {
    if (typeof name !== 'string' || name.length > 160 || !/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/u.test(name)
      || name.split('/').some((part) => part === '.' || part === '..' || part.endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part)) || name === scaffoldMarker || name === recoveryLock) throw new TypeError('Scaffold output path is invalid.');
    const content = Buffer.from(value);
    bytes += content.byteLength;
    return { name, content };
  });
  if (bytes > maximumBytes || new Set(entries.map(({ name }) => name.toLowerCase())).size !== entries.length
    || entries.some(({ name }) => entries.some((entry) => entry.name.toLowerCase().startsWith(`${name.toLowerCase()}/`)))) throw new TypeError('Scaffold outputs exceed their bounds or collide.');
  return Object.freeze(entries);
}

export async function createScaffold(root, files, { signal } = {}) {
  const plan = scaffoldPlan(files);
  root = path.resolve(root);
  signal?.throwIfAborted();
  await mkdir(root);
  const identity = await lstat(root);
  const marker = { version: 1, token: randomUUID(), pid: process.pid,
    files: plan.map(({ name, content }) => ({ name, content: content.toString('base64') })) };
  let markerWritten = false;
  try {
    await writeExclusive(path.join(root, scaffoldMarker), JSON.stringify(marker));
    markerWritten = true;
    for (const { name, content } of plan) {
      signal?.throwIfAborted();
      await assertRoot(root, identity);
      const directory = path.dirname(path.join(root, name));
      await mkdir(directory, { recursive: true });
      await assertDirectory(root, directory);
      await writeExclusive(path.join(root, name), content);
    }
    signal?.throwIfAborted();
    await assertRoot(root, identity);
    await unlink(path.join(root, scaffoldMarker));
    return Object.freeze({ root, files: Object.freeze(plan.map(({ name }) => name)) });
  } catch (error) {
    try {
      await assertRoot(root, identity);
      if (markerWritten) await recoverScaffold(root, marker.token, { ownProcess: true });
      else await rmdir(root);
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Scaffold failed; partial output remains at ${root}. Inspect status; recover only with a valid ownership token. Preserve invalid metadata for inspection.`);
    }
    throw error;
  }
}

async function writeExclusive(filename, content) {
  const handle = await open(filename, 'wx', 0o600);
  let identity;
  let failure;
  try { identity = await handle.stat(); await handle.writeFile(content); await handle.sync(); } catch (error) { failure = error; }
  finally { await handle.close().catch((error) => { failure = failure ? new AggregateError([failure, error], 'Scaffold write and close failed.') : error; }); }
  if (failure) {
    try {
      const current = await lstat(filename);
      if (identity && current.dev === identity.dev && current.ino === identity.ino && !current.isSymbolicLink()) await unlink(filename);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') throw new AggregateError([failure, cleanupError], 'Scaffold write failed and its partial file could not be removed.');
    }
    throw failure;
  }
}

export async function scaffoldStatus(root) {
  root = path.resolve(root);
  const stat = await lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Scaffold target must be a real directory.');
  const markerPath = path.join(root, scaffoldMarker);
  const markerStat = await lstat(markerPath).catch((error) => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (!markerStat) return Object.freeze({ root, partial: false });
  if (!markerStat.isFile() || markerStat.isSymbolicLink() || markerStat.size > maximumBytes * 2) throw new Error('Scaffold ownership marker is invalid.');
  const marker = JSON.parse((await readBoundedFile(markerPath, maximumBytes * 2)).content.toString('utf8'));
  if (!marker || marker.version !== 1 || !/^[a-f0-9-]{36}$/u.test(marker.token) || !Number.isSafeInteger(marker.pid) || marker.pid < 1
    || !Array.isArray(marker.files) || marker.files.some((entry) => typeof entry?.content !== 'string'
      || Buffer.from(entry.content, 'base64').toString('base64') !== entry.content)) throw new Error('Scaffold ownership marker is invalid.');
  scaffoldPlan(new Map(marker.files.map(({ name, content }) => [name, Buffer.from(content, 'base64')])));
  if (new Set(marker.files.map(({ name }) => name)).size !== marker.files.length) throw new Error('Scaffold ownership marker is invalid.');
  let active = true;
  try { process.kill(marker.pid, 0); } catch (error) { if (error.code === 'ESRCH') active = false; }
  return Object.freeze({ root, partial: true, active, token: marker.token, marker });
}

export async function recoverScaffold(root, token, { ownProcess = false } = {}) {
  root = path.resolve(root);
  const state = await scaffoldStatus(root);
  if (!state.partial || state.token !== token || state.active && !(ownProcess && state.marker.pid === process.pid)) throw new Error('Recovery requires the matching partial scaffold token and an inactive creator.');
  const identity = await lstat(root);
  await acquireRecoveryLock(root, identity, token);
  let markerRemoved = false;
  try {
    const allowed = new Map(state.marker.files.map(({ name, content }) => [name, Buffer.from(content, 'base64')]));
    const directories = new Set(['']);
    for (const name of allowed.keys()) {
      let parent = path.posix.dirname(name);
      while (parent !== '.') { directories.add(parent); parent = path.posix.dirname(parent); }
    }
    const files = [];
    for (const directory of directories) {
      const current = path.join(root, directory);
      await assertRoot(root, identity);
      const present = await lstat(current).catch((error) => { if (error.code === 'ENOENT') return undefined; throw error; });
      if (!present) continue;
      if (!present.isDirectory() || present.isSymbolicLink()) throw new Error('Recovery refuses symbolic links or changed directories.');
      await assertDirectory(root, current);
      const entries = await readdir(current, { withFileTypes: true }).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
      for (const entry of entries) {
        const name = directory ? `${directory}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) throw new Error('Recovery refuses symbolic links.');
        if (entry.isDirectory() && directories.has(name)) continue;
        if (!directory && [scaffoldMarker, recoveryLock].includes(name) && entry.isFile()) continue;
        if (!entry.isFile() || !allowed.has(name)) throw new Error(`Recovery refuses unrelated output: ${name}`);
        const expected = allowed.get(name);
        const filename = path.join(root, name);
        const { content: actual, stat } = await readBoundedFile(filename, expected.byteLength);
        if (!actual.equals(expected.subarray(0, actual.byteLength))) throw new Error(`Recovery refuses changed output: ${name}`);
        files.push({ filename, stat });
      }
    }
    for (const { filename, stat } of files) {
      await assertRoot(root, identity);
      await assertDirectory(root, path.dirname(filename));
      if (!sameFile(await lstat(filename), stat)) throw new Error('Recovery output changed before cleanup.');
      await unlink(filename);
    }
    for (const directory of [...directories].filter(Boolean).sort((a, b) => b.length - a.length)) {
      await assertRoot(root, identity);
      await rmdir(path.join(root, directory)).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    }
    await assertRoot(root, identity);
    await unlink(path.join(root, scaffoldMarker));
    markerRemoved = true;
    await unlink(path.join(root, recoveryLock)).catch((cleanupError) => { if (cleanupError.code !== 'ENOENT') throw cleanupError; });
    await rmdir(root);
    return Object.freeze({ root, recovered: true });
  } catch (error) {
    const errors = [error];
    try {
      await assertRoot(root, identity);
      await unlink(path.join(root, recoveryLock)).catch((cleanupError) => { if (cleanupError.code !== 'ENOENT') throw cleanupError; });
    } catch (cleanupError) { errors.push(cleanupError); }
    if (markerRemoved) throw new AggregateError(errors, `Scaffold recovery failed after removing its ownership marker at ${root}. Preserve any remaining target for inspection; token recovery is unavailable.`);
    if (errors.length > 1) throw new AggregateError(errors, `Scaffold recovery failed at ${root}; inspect the target and recover only with a valid ownership marker.`);
    throw error;
  }
}

async function acquireRecoveryLock(root, identity, token) {
  const filename = path.join(root, recoveryLock);
  try { await writeExclusive(filename, JSON.stringify({ pid: process.pid, token })); return; }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const stat = await lstat(filename);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 256) throw new Error('Recovery ownership is invalid; preserve the target for inspection.');
  const owner = JSON.parse((await readBoundedFile(filename, 256)).content.toString('utf8'));
  if (owner.token !== token || !Number.isSafeInteger(owner.pid) || owner.pid < 1) throw new Error('Recovery ownership is invalid; preserve the target for inspection.');
  try { process.kill(owner.pid, 0); throw new Error('A recovery operation is already active.'); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
  await assertRoot(root, identity);
  const current = await lstat(filename);
  if (current.dev !== stat.dev || current.ino !== stat.ino || current.mtimeMs !== stat.mtimeMs) throw new Error('Recovery ownership changed.');
  await unlink(filename);
  await writeExclusive(filename, JSON.stringify({ pid: process.pid, token }));
}

function sameFile(actual, expected) {
  return actual.isFile() && !actual.isSymbolicLink() && actual.dev === expected.dev && actual.ino === expected.ino
    && actual.size === expected.size && actual.mtimeMs === expected.mtimeMs;
}

async function readBoundedFile(filename, maximum) {
  const stat = await lstat(filename);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maximum) throw new Error('Scaffold file exceeds its bounds or changed ownership.');
  const handle = await open(filename, 'r');
  try {
    if (!sameFile(await handle.stat(), stat)) throw new Error('Scaffold file changed ownership.');
    const content = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < content.byteLength) {
      const { bytesRead } = await handle.read(content, offset, content.byteLength - offset, offset);
      if (bytesRead === 0) throw new Error('Scaffold file was truncated.');
      offset += bytesRead;
    }
    if (!sameFile(await handle.stat(), stat) || !sameFile(await lstat(filename), stat)) throw new Error('Scaffold file changed while reading.');
    return { content, stat };
  } finally { await handle.close(); }
}

async function assertRoot(root, expected) {
  const actual = await lstat(root);
  if (!actual.isDirectory() || actual.isSymbolicLink() || actual.dev !== expected.dev || actual.ino !== expected.ino) throw new Error('Scaffold ownership changed; cleanup was refused.');
}
async function assertDirectory(root, directory) {
  const rootReal = await realpath(root);
  const relative = path.relative(rootReal, await realpath(directory));
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Scaffold output escaped its target.');
  let current = directory;
  while (current !== root) {
    if ((await lstat(current)).isSymbolicLink()) throw new Error('Scaffold refuses symbolic links.');
    current = path.dirname(current);
  }
}
