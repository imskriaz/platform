import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Inspect the rejected candidate without installing or executing its runtime.
const version = '0.23.0';
const integrity = 'sha512-sBnch+YIE3C6Bq+Z100GJs2y0rykxjcYW04m5iGJjMcBSqxQSmA3VKtDe742uPmPqQRJnKRBPrPuaiBmR2a78g==';
const response = await fetch('https://registry.npmjs.org/@puckeditor%2fcore/' + version, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
assert.equal(response.status, 200);
const metadata = await response.json();
assert.equal(metadata.version, version);
assert.equal(metadata.license, 'MIT');
assert.equal(metadata.dist.integrity, integrity);
const url = new URL(metadata.dist.tarball);
assert.equal(url.origin, 'https://registry.npmjs.org');
const archive = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
assert.equal(archive.status, 200);
const chunks = []; let bytes = 0;
for await (const chunk of archive.body) {
  bytes += chunk.byteLength;
  assert.ok(bytes <= 10 * 1024 * 1024, 'Candidate artifact exceeds its inspection bound.');
  chunks.push(chunk);
}
assert.equal('sha512-' + createHash('sha512').update(Buffer.concat(chunks)).digest('base64'), integrity);
const owningPackage = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
assert.equal(owningPackage.dependencies['@puckeditor/core'], undefined, 'Rejected candidate must not remain an owning dependency.');
console.log(JSON.stringify({ package: metadata.name, version, license: metadata.license, reactPeers: metadata.peerDependencies,
  integrity, verifiedArtifactBytes: bytes, decision: 'Retain the canonical Page canvas',
  reasons: ['Repeated rendered reparenting failures in the candidate adapter', 'Additional transient tree and history synchronization', 'No demonstrated reduction in complete authoring work attributable to the library'],
  measurementScope: 'Core patterns also work on the canonical canvas. Pattern-versus-manual authoring does not establish a Puck benefit.',
  shippedCandidateBytes: null, authoringTiming: null, evidenceAuthority: 'docs/34-BUILDER_LIBRARY_EVALUATION_PLAN.md',
}, null, 2));
