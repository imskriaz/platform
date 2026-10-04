'use client';

import '@mdxeditor/editor/style.css';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  ChangeCodeMirrorLanguage,
  CodeToggle,
  ConditionalContents,
  CreateLink,
  DiffSourceToggleWrapper,
  InsertCodeBlock,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  type MDXEditorMethods,
  Separator,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  imagePlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  maxLengthPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
} from '@mdxeditor/editor';
import { ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AssetPickerDialog } from './AssetPickerDialog';
import { useAdminTranslations } from './adminLocalization';

export function RichContentEditorClient({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const __ = useAdminTranslations();
  const editorRef = useRef<MDXEditorMethods>(null);
  const mediaButtonRef = useRef<HTMLButtonElement>(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [parseError, setParseError] = useState('');

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.getMarkdown() !== value) editor.setMarkdown(value);
  }, [value]);

  return (
    <div>
      <div className="mb-1 flex min-h-11 items-center sm:min-h-9">
        <button
          ref={mediaButtonRef}
          type="button"
          className="inline-flex min-h-11 items-center gap-2 border border-[var(--teal-600)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--link)] hover:bg-[var(--accent-subtle)] sm:min-h-9"
          onClick={() => setMediaOpen(true)}
        >
          <ImageIcon size={16} aria-hidden="true" />
          {__('Add Media')}
        </button>
      </div>
      <MDXEditor
        ref={editorRef}
        className="admin-rich-editor"
        contentEditableClassName="admin-rich-editor-content"
        markdown={value}
        onChange={(markdown: string, initialMarkdownNormalize: boolean) => {
          setParseError('');
          if (!initialMarkdownNormalize) onChange(markdown);
        }}
        onError={() => setParseError(__('Some source formatting could not be shown visually. Correct it in Code view.'))}
        translation={(_key, defaultValue, interpolations = {}) => __(
          defaultValue.replace(/\{\{([a-z][a-z0-9_]*)\}\}/giu, '{$1}'),
          interpolations as Readonly<Record<string, string | number>>,
        )}
        plugins={[
          headingsPlugin(),
          listsPlugin(),
          quotePlugin(),
          thematicBreakPlugin(),
          linkPlugin(),
          linkDialogPlugin(),
          tablePlugin(),
          imagePlugin({ disableImageResize: false, allowSetImageDimensions: true }),
          codeBlockPlugin({ defaultCodeBlockLanguage: 'txt' }),
          codeMirrorPlugin({
            codeBlockLanguages: {
              txt: 'Plain text',
              js: 'JavaScript',
              ts: 'TypeScript',
              css: 'CSS',
              html: 'HTML',
              json: 'JSON',
              bash: 'Shell',
            },
          }),
          markdownShortcutPlugin(),
          maxLengthPlugin(32768),
          diffSourcePlugin({ viewMode: 'rich-text' }),
          toolbarPlugin({
            toolbarContents: () => (
              <DiffSourceToggleWrapper options={['rich-text', 'source']}>
                <ConditionalContents
                  options={[
                    {
                      when: (editor: { editorType?: string } | null) => editor?.editorType === 'codeblock',
                      contents: () => (
                        <>
                          <UndoRedo />
                          <Separator />
                          <ChangeCodeMirrorLanguage />
                        </>
                      ),
                    },
                    {
                      fallback: () => (
                        <>
                          <UndoRedo />
                          <Separator />
                          <BlockTypeSelect />
                          <BoldItalicUnderlineToggles />
                          <CodeToggle />
                          <Separator />
                          <ListsToggle />
                          <CreateLink />
                          <InsertTable />
                          <InsertThematicBreak />
                          <InsertCodeBlock />
                        </>
                      ),
                    },
                  ]}
                />
              </DiffSourceToggleWrapper>
            ),
          }),
        ]}
      />
      {parseError && <p className="mt-1 border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs text-[var(--warning)]" role="alert">{parseError}</p>}
      <AssetPickerDialog
        open={mediaOpen}
        triggerRef={mediaButtonRef}
        title={__('Add Media')}
        description={__('Upload an image or choose one from the Site Media Library.')}
        selectLabel={__('Insert into content')}
        onClose={() => setMediaOpen(false)}
        onSelect={(asset) => {
          const alt = asset.alt_text.replaceAll('[', '\\[').replaceAll(']', '\\]');
          editorRef.current?.focus(() => editorRef.current?.insertMarkdown(`![${alt}](${asset.content_url})`), { defaultSelection: 'rootEnd' });
          setMediaOpen(false);
        }}
      />
    </div>
  );
}
