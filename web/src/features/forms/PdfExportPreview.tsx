'use client';

import {
  CoreSchemaForm,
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
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import type { FormDefinition } from './types';

export function PdfExportPreview({ open, draft, onClose }: { open: boolean; draft: FormDefinition; onClose: () => void }) {
  const __ = useAdminTranslations();
  const [values, setValues] = useState<FieldValueMap>({});

  useEffect(() => {
    if (open) setValues(defaultValues(draft.schema.groups as FieldGroupDefinition[]));
  }, [draft.schema, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#f0f0f1] print:static print:overflow-visible print:bg-white" role="dialog" aria-label={__('PDF export preview')}>
      <div className="mx-auto flex min-h-screen w-full max-w-[1100px] flex-col gap-3 p-4 sm:p-6 print:block print:max-w-none print:p-0">
        <div className="flex items-center justify-between gap-3 print:hidden">
          <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] px-2 text-[13px] font-medium text-[var(--link)] hover:bg-white" onClick={onClose}><ArrowLeft size={15} aria-hidden="true" /> {__('Back to builder')}</button>
          <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] bg-[var(--accent-strong)] px-3 text-[13px] font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-strong)]" onClick={() => window.print()}><Download size={15} aria-hidden="true" /> {__('Export PDF')}</button>
        </div>
        <p className="text-[13px] text-[var(--text-secondary)] print:hidden">{__('The same fields are shown in a print-ready layout. Choose “Save as PDF” in the print dialog.')}</p>
        <article className="min-h-[297mm] bg-white p-6 shadow-sm [&_:disabled]:opacity-100 [&_input:disabled]:bg-white [&_select:disabled]:bg-white [&_textarea:disabled]:bg-white sm:p-10 print:min-h-0 print:p-[15mm] print:shadow-none" aria-labelledby="pdf-export-title">
          <header className="mb-8 border-b border-slate-300 pb-5">
            <h1 id="pdf-export-title" className="text-2xl font-semibold text-slate-950">{draft.name}</h1>
            {draft.description.trim() && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{draft.description}</p>}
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
    </div>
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
