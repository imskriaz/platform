import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createScaffold, scaffoldPlan, scaffoldStatus, recoverScaffold } from './scaffold-target.mjs';
import * as contracts from '../api/src/http/operation-contracts.ts';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const adminTermOperationIds = Object.freeze(['listAdminTerms', 'createAdminTerm', 'getAdminTerm', 'updateAdminTerm', 'deleteAdminTerm']);
const usage = `api-feature create --family admin-terms --root <new directory> [--dry-run true]
api-feature check|check-types|test --root <generated directory>
api-feature status --root <directory>; recover --root <directory> --token <status token>
Generates an executable reference to the existing AdminTerms operation family and owner ports.
It uses canonical OpenAPI types, operation registration and service/repository implementations.
No new endpoint, schema, migration or permission is created. Supply the owning authenticated runtime.
Package scripts: check, check-types and test. Set PLATFORM_REPOSITORY_ROOT after moving the checkout.`;

export async function runApiFeatureTool(arguments_) {
  const [command, ...rest] = arguments_;
  if (['help', '--help', '-h'].includes(command)) return { usage };
  const allowed = { create: ['family', 'root', 'dry-run'], check: ['root'], 'check-types': ['root'], test: ['root'], status: ['root'], recover: ['root', 'token'] }[command];
  if (!allowed) throw new Error(usage);
  const options = new Map();
  for (let index = 0; index < rest.length; index += 2) {
    const key = rest[index]?.slice(2);
    const value = rest[index + 1];
    if (!rest[index]?.startsWith('--') || !allowed.includes(key) || options.has(key) || !value || value.startsWith('--')) throw new Error('Expected unique supported --name value options.');
    options.set(key, value);
  }
  if (!options.has('root')) throw new Error('--root is required.');
  const root = path.resolve(options.get('root'));
  if (command === 'status') {
    const state = await scaffoldStatus(root);
    return { root: state.root, partial: state.partial, ...(state.partial ? { active: state.active, token: state.token } : {}) };
  }
  if (command === 'recover') {
    if (!options.has('token')) throw new Error('--token is required.');
    return recoverScaffold(root, options.get('token'));
  }
  if (command !== 'create') {
    execFileSync(process.execPath, ['.platform-tool.mjs', command], { cwd: root, stdio: 'inherit', timeout: 60_000 });
    return { command, family: 'admin-terms', root };
  }
  if (options.get('family') !== 'admin-terms') throw new Error('Only the verified --family admin-terms is supported.');
  if (options.has('dry-run') && !['true', 'false'].includes(options.get('dry-run'))) throw new Error('--dry-run must be true or false.');
  for (const id of adminTermOperationIds) {
    if (contracts[`${id}Operation`]?.operationId !== id) throw new Error(`Canonical registration is missing for ${id}.`);
  }
  const files = new Map();
  for (const filename of ['feature.mts', 'fixture.mts', 'common.test.mts', 'example.test.mts', 'README.md']) {
    files.set(filename, await readFile(new URL(`./scaffold-fixtures/admin-terms/${filename}`, import.meta.url)));
  }
  files.set('package.json', `${JSON.stringify({ name: '@platform/admin-terms-reference', private: true, version: '1.0.0', type: 'module',
    scripts: { check: 'node .platform-tool.mjs check', 'check-types': 'node .platform-tool.mjs check-types', test: 'node .platform-tool.mjs test' } }, null, 2)}\n`);
  files.set('.platform-tool.mjs', apiRunner());
  files.set('.gitignore', '.platform-types.tsbuildinfo\n.platform-types.tsbuildinfo.*.tmp\n');
  const plan = scaffoldPlan(files);
  if (options.get('dry-run') === 'true') return { command, family: 'admin-terms', root, dryRun: true, files: plan.map(({ name, content }) => ({ name, bytes: content.byteLength })) };
  await createScaffold(root, files);
  return { command, family: 'admin-terms', root };
}

function apiRunner() {
  return `import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const platform = process.env.PLATFORM_REPOSITORY_ROOT ? path.resolve(process.env.PLATFORM_REPOSITORY_ROOT) : fileURLToPath(${JSON.stringify(pathToFileURL(repositoryRoot).href)});
export function platformModule(relative) { return import(pathToFileURL(path.join(platform, relative)).href); }
async function runCommand() {
  const command = process.argv[2];
  if (command === 'test') execFileSync(process.execPath, ['--test', 'common.test.mts', 'example.test.mts'], { cwd: root, stdio: 'inherit', timeout: 60000 });
  else if (command === 'check') {
    const feature = await import('./feature.mts');
    if (feature.adminTermsOperations.length !== ${adminTermOperationIds.length}) throw new Error('The canonical operation family is incomplete.');
    process.stdout.write('AdminTerms reference imports current contracts and owner implementations.\\n');
  } else if (command === 'check-types') {
    const require = createRequire(path.join(platform, 'package.json'));
    const ts = require('typescript');
    const authority = ts.readConfigFile(path.join(platform, 'api/tsconfig.json'), ts.sys.readFile);
    if (authority.error) throw new Error('The Platform API compiler configuration is unreadable.');
    const config = ts.parseJsonConfigFileContent(authority.config, ts.sys, path.join(platform, 'api'));
    const cache = path.join(root, '.platform-types.tsbuildinfo');
    const program = ts.createIncrementalProgram({
      rootNames: ['feature.mts', 'fixture.mts', 'common.test.mts', 'example.test.mts'].map((file) => path.join(root, file)),
      options: { ...config.options, noEmit: true, incremental: true, tsBuildInfoFile: cache.replaceAll('\\\\', '/'), allowJs: true, types: ['node'],
      typeRoots: [path.join(platform, 'node_modules/@types'), path.join(platform, 'api/node_modules/@types')],
      paths: { ...config.options.paths, '#platform/*': [path.join(platform, '*')] } }
    });
    const diagnostics = [...config.errors, ...ts.getPreEmitDiagnostics(program)];
    if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: (file) => file, getCurrentDirectory: () => root, getNewLine: () => '\\n'
    }));
    // Persist only a successful full-graph check; atomic replacement tolerates concurrent callers.
    const emitted = program.emit(undefined, (file, content) => {
      if (path.resolve(file) !== cache) throw new Error('Typechecking must emit only disposable build information.');
      const temporary = cache + '.' + randomUUID() + '.tmp';
      let descriptor;
      let owned = false;
      const failures = [];
      try {
        descriptor = openSync(temporary, 'wx');
        owned = true;
        writeFileSync(descriptor, content);
        closeSync(descriptor);
        descriptor = undefined;
        renameSync(temporary, cache);
      } catch (error) { failures.push(error); }
      finally {
        if (descriptor !== undefined) try { closeSync(descriptor); } catch (error) { failures.push(error); }
        if (owned) try { rmSync(temporary, { force: true }); } catch (error) { failures.push(error); }
      }
      if (failures.length > 1) throw new AggregateError(failures, failures.map((error) => error.message).join('; cache cleanup: '));
      if (failures.length) throw failures[0];
    });
    if (emitted.diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(emitted.diagnostics, {
      getCanonicalFileName: (file) => file, getCurrentDirectory: () => root, getNewLine: () => '\\n'
    }));
  } else throw new Error('Expected check, check-types or test.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCommand().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runApiFeatureTool(process.argv.slice(2));
  process.stdout.write('usage' in result ? `${result.usage}\n` : `${JSON.stringify(result)}\n`);
}
