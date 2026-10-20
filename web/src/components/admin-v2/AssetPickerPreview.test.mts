/* VM hooks execute the component's real callbacks; browser acceptance owns rendered interaction. */
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-function-type */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import Uppy from '@uppy/core';
import ImageEditor from '@uppy/image-editor';
import { assetPickerPreview, DEFAULT_ASSET_PICKER_RESTRICTIONS, type AssetPickerKind } from './AssetPickerModel.ts';

const source = await readFile(new URL('./AssetPickerDialog.tsx', import.meta.url), 'utf8');
const syntax = ts.createSourceFile('AssetPickerDialog.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const functions = ['AssetUpload', 'uppyLocale'].map(name => {
  const declaration = syntax.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, name);
  return declaration.getText(syntax);
});
const compiled = ts.transpileModule(`${functions.join('\n')}\nexport { AssetUpload };`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
type Node = { type: unknown; props: Record<string, any> };
const nodes = (value: any): Node[] => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];

function previewURLs(t: TestContext) {
  const created: { data: Blob; url: string }[] = [], revoked: string[] = [];
  t.mock.method(URL, 'createObjectURL', (data: Blob) => {
    const url = `blob:picker-${created.length + 1}`;
    created.push({ data, url });
    return url;
  });
  t.mock.method(URL, 'revokeObjectURL', (url: string) => revoked.push(url));
  return { created, revoked, assertReleased() {
    assert.deepEqual([...revoked].sort(), created.map(item => item.url).sort(), 'Every owned URL is revoked exactly once');
  } };
}

function mount(t: TestContext, kind: AssetPickerKind = 'image') {
  const slots: { value?: any; deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0, changed = false, effects: (() => void)[] = [];
  const same = (a: unknown[] | undefined, b: unknown[]) => a?.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const uploaded: unknown[] = [], pending: boolean[] = [], errors: unknown[] = [];
  const translate = (message: string) => message;
  const jsx = (type: unknown, props: Record<string, any>) => ({ type, props });
  const loaded = { exports: {} as { AssetUpload: (props: unknown) => Node } };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, {
    Uppy, ImageEditor, assetPickerPreview, DEFAULT_ASSET_PICKER_RESTRICTIONS, File,
    DashboardComponent: 'Dashboard', Button: 'Button', Input: 'Input',
    useAdminTranslations: () => translate,
    useUploadAdminAsset: () => ({ isPending: false }),
    useId: () => ':picker:',
    useState(initial: any) {
      const slot = slots[cursor++] ??= { value: initial };
      return [slot.value, (value: any) => { if (!Object.is(value, slot.value)) { slot.value = value; changed = true; } }];
    },
    useMemo(factory: () => unknown, deps: unknown[]) {
      const slot = slots[cursor++] ??= {};
      if (!same(slot.deps, deps)) { slot.deps = deps; slot.value = factory(); }
      return slot.value;
    },
    useEffect(effect: () => void | (() => void), deps: unknown[]) {
      const slot = slots[cursor++] ??= {};
      if (!same(slot.deps, deps)) { slot.deps = deps; effects.push(() => { slot.cleanup?.(); slot.cleanup = effect() || undefined; }); }
    },
  }) as Function;
  execute((name: string) => name === 'react/jsx-runtime' ? { jsx, jsxs: jsx } : assert.fail(name), loaded, loaded.exports);
  const props = { kind, disabled: false, onPendingChange: (value: boolean) => pending.push(value), onUploaded: (value: unknown) => uploaded.push(value) };
  const render = () => {
    let tree: Node[], remaining = 12;
    do {
      assert.ok(remaining--, 'Component render must settle');
      cursor = 0; changed = false;
      tree = nodes(loaded.exports.AssetUpload(props));
      const current = effects; effects = []; current.forEach(effect => effect());
    } while (changed);
    return tree;
  };
  const dashboard = render().find(node => node.type === 'Dashboard');
  assert.ok(dashboard);
  assert.equal(dashboard.props.disableThumbnailGenerator, true, 'Dashboard must not create an asynchronous thumbnail queue');
  const uppy = dashboard.props.uppy as Uppy;
  uppy.iteratePlugins(plugin => assert.doesNotMatch(plugin.id, /ThumbnailGenerator/u));
  uppy.setOptions({ infoTimeout: 0, logger: { debug() {}, warn() {}, error(message: unknown) { errors.push(message); } } });
  const unmount = () => slots.forEach(slot => { const cleanup = slot.cleanup; slot.cleanup = undefined; cleanup?.(); });
  t.after(unmount);
  return { uppy, render, unmount, uploaded, pending, errors };
}

function add(uppy: Uppy, name = 'portrait.png', type = 'image/png', data = new Blob(['image'], { type })) {
  return uppy.addFile({ name, type, data });
}

test('actual editor save closes its cropper and editor URL while retaining the cropped preview', (t) => {
  const urls = previewURLs(t), f = mount(t);
  assert.deepEqual(f.pending, [false]);
  const id = add(f.uppy);
  assert.equal(f.uppy.getFile(id).preview, urls.created[0]?.url);
  assert.equal(urls.created.length, 1);
  f.render();
  const editor = f.uppy.getPlugin('ImageEditor');
  assert.ok(editor);
  editor.start(f.uppy.getFile(id));
  let destroyed = 0;
  const cropped = new Blob(['cropped'], { type: 'image/png' });
  editor.cropper = {
    getCroppedCanvas: () => ({ width: 20, height: 20, toBlob: (callback: (blob: Blob) => void) => callback(cropped) }),
    destroy() { destroyed++; },
  } as unknown as NonNullable<typeof editor.cropper>;
  editor.save();
  const saved = f.uppy.getFile(id);
  assert.notEqual(saved.data, urls.created[0]?.data);
  assert.equal(saved.preview, urls.created.at(-1)?.url);
  assert.equal(urls.created.length, 3, 'Original preview, editor URL and cropped preview only');
  assert.equal(destroyed, 1, 'Completion must destroy the live cropper without a manual stop');
  assert.equal(editor.cropper, null);
  assert.equal(editor.getObjectUrl(), null);
  assert.deepEqual([...urls.revoked].sort(), urls.created.slice(0, 2).map(item => item.url).sort());
  f.uppy.emit('file-editor:cancel', saved);
  f.render();
  assert.equal(urls.created.length, 3, 'Cancel and rerender reuse the current preview');
  assert.ok(f.uploaded.every(value => value === undefined));
  f.uppy.removeFile(id);
  f.unmount(); f.unmount();
  urls.assertReleased();
  assert.deepEqual(f.errors, []);
});

test('cancel destroys the old cropper, preserves selection and permits clean reopen and repeated cancel', (t) => {
  const urls = previewURLs(t), f = mount(t);
  const id = add(f.uppy);
  const original = f.uppy.getFile(id);
  const editor = f.uppy.getPlugin('ImageEditor');
  assert.ok(editor);
  let destroyed = 0;
  for (let cycle = 0; cycle < 2; cycle++) {
    editor.start(f.uppy.getFile(id));
    assert.equal(editor.cropper, null, 'Reopen must allow initCropper to attach to the new editor DOM');
    editor.cropper = { destroy() { destroyed++; } } as unknown as NonNullable<typeof editor.cropper>;
    f.uppy.emit('file-editor:cancel', f.uppy.getFile(id));
    f.render();
    assert.equal(editor.cropper, null);
    assert.equal(editor.getObjectUrl(), null);
    assert.equal(destroyed, cycle + 1);
    assert.equal(f.uppy.getFile(id).data, original.data);
    assert.equal(f.uppy.getFile(id).preview, original.preview);
    assert.equal(urls.created.length, cycle + 2, 'Cancel does not allocate another selected-image preview');
    const revoked = [...urls.revoked];
    f.uppy.emit('file-editor:cancel', f.uppy.getFile(id));
    assert.deepEqual(urls.revoked, revoked, 'Repeated cancel cannot revoke an already-released URL');
    assert.equal(destroyed, cycle + 1);
  }
  assert.ok(!urls.revoked.includes(original.preview!));
  f.unmount(); f.unmount();
  urls.assertReleased();
  assert.deepEqual(f.errors, []);
});

test('rejected duplicate, unsupported and oversized files allocate no preview; video has no image preview or editor', (t) => {
  const urls = previewURLs(t), f = mount(t);
  assert.throws(() => add(f.uppy, 'bad.svg', 'image/svg+xml'));
  assert.throws(() => add(f.uppy, 'large.png', 'image/png', new Blob([new Uint8Array(DEFAULT_ASSET_PICKER_RESTRICTIONS.maxFileSize + 1)], { type: 'image/png' })));
  assert.equal(urls.created.length, 0);
  add(f.uppy);
  assert.throws(() => add(f.uppy));
  assert.throws(() => add(f.uppy, 'other.png'));
  assert.equal(urls.created.length, 1);
  f.unmount();
  for (const kind of ['media', 'video'] as const) {
    const video = mount(t, kind);
    const id = add(video.uppy, 'movie.mp4', 'video/mp4');
    assert.equal(video.uppy.getFile(id).preview, undefined);
    if (kind === 'video') assert.equal(video.uppy.getPlugin('ImageEditor'), undefined);
    video.uppy.removeFile(id); video.unmount();
  }
  assert.equal(urls.created.length, 1);
  urls.assertReleased();
});

test('repeated upload-tab and dialog teardown releases active preview and ImageEditor URLs synchronously', (t) => {
  const urls = previewURLs(t);
  for (let cycle = 0; cycle < 3; cycle++) {
    const f = mount(t, 'media');
    const id = add(f.uppy, `open-${cycle}.png`);
    const editor = f.uppy.getPlugin('ImageEditor');
    assert.ok(editor);
    editor.start(f.uppy.getFile(id));
    let destroyed = 0;
    editor.cropper = { destroy() { destroyed++; } } as unknown as NonNullable<typeof editor.cropper>;
    f.unmount(); f.unmount();
    assert.equal(destroyed, 1);
    assert.equal(editor.cropper, null);
    assert.equal(editor.getObjectUrl(), null);
    assert.deepEqual(f.uppy.getFiles(), []);
    urls.assertReleased();
    assert.deepEqual(f.errors, []);
  }
  assert.equal(urls.created.length, 6, 'Each mount owns only one preview and one editor URL');
});
