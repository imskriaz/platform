'use client';

import {
  Button,
  CoreSchemaForm,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@platform/ui';
import {
  defaultValueForField,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValue,
  type FieldValueMap,
} from '@platform/field';
import { ArrowLeft, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAdminTranslations } from './host.tsx';
import type { FormDefinition } from './types.ts';

export function PdfExportPreview({ open, draft, onClose }: { open: boolean; draft: FormDefinition; onClose: () => void }) {
  const __ = useAdminTranslations();
  const [values, setValues] = useState<FieldValueMap>({});

  useEffect(() => {
    if (open) setValues(defaultValues(draft.schema.groups as FieldGroupDefinition[]));
  }, [draft.schema, open]);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogContent data-form-print-root className="h-dvh max-h-none w-full max-w-none overflow-y-auto rounded-none border-0 bg-[var(--surface-2)] shadow-none print:static print:block print:h-auto print:overflow-visible print:bg-white" style={{ left: 0, top: 0, transform: 'none' }}>
      <DialogTitle className="sr-only">{__('PDF export preview')}</DialogTitle>
      <div className="mx-auto flex min-h-screen w-full max-w-[var(--site-content-width)] flex-col gap-3 p-4 sm:p-6 print:block print:min-h-0 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 pr-12 print:hidden">
          <Button variant="ghost" type="button" className="gap-1.5 px-2 text-[13px] text-[var(--link)]" onClick={onClose}><ArrowLeft size={15} aria-hidden="true" /> {__('Back to builder')}</Button>
          <Button type="button" className="gap-1.5 px-3 text-[13px]" onClick={() => window.print()}><Download size={15} aria-hidden="true" /> {__('Export PDF')}</Button>
        </div>
        <DialogDescription className="text-[13px] text-[var(--text-secondary)] print:hidden">{__('The same fields are shown in a print-ready layout. Choose “Save as PDF” in the print dialog.')}</DialogDescription>
        <article className="min-h-[297mm] bg-[var(--surface)] p-6 text-[var(--text-primary)] shadow-sm [&_:disabled]:opacity-100 [&_input:disabled]:bg-[var(--surface)] [&_select:disabled]:bg-[var(--surface)] [&_textarea:disabled]:bg-[var(--surface)] sm:p-10 print:min-h-0 print:bg-white print:p-[15mm] print:text-black print:shadow-none" aria-labelledby="pdf-export-title">
          <header className="mb-5 border-b border-[var(--border)] pb-4 print:border-gray-300">
            <h1 id="pdf-export-title" className="text-2xl font-semibold">{draft.name}</h1>
            {draft.description.trim() && <p className="mt-2 max-w-prose text-sm leading-6 text-[var(--text-secondary)] print:text-gray-600">{draft.description}</p>}
          </header>
          <CoreSchemaForm
            translate={__}
            schema={printableSchema(draft.schema as FieldSchemaDefinition)}
            values={values}
            disabled
            onValuesChange={setValues}
          />
        </article>
      </div>
    </DialogContent>
    </Dialog>
  );
}

function printableSchema(schema: FieldSchemaDefinition): FieldSchemaDefinition {
  return {
    ...schema,
    groups: schema.groups.map((group) => ({ ...group, step: undefined })),
  };
}

function defaultValues(groups: readonly FieldGroupDefinition[]): FieldValueMap {
  const values: Record<string, FieldValue | undefined> = {};

  function visit(group: FieldGroupDefinition, repeatedAncestor: boolean) {
    const repeated = repeatedAncestor || group.repeat !== undefined;
    if (!repeated) {
      for (const field of [...group.fields].sort((left, right) => left.sort_order - right.sort_order)) {
        if (!field.repeat) values[field.key] = defaultValueForField(field, values);
      }
    }
    for (const child of [...group.groups].sort((left, right) => left.sort_order - right.sort_order)) visit(child, repeated);
  }

  for (const group of [...groups].sort((left, right) => left.sort_order - right.sort_order)) visit(group, false);
  return values;
}
