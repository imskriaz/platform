import { compileTextTemplateSource, renderTextTemplate, type TextTemplateNode } from '@platform/extensions/theme-template-parser';
import type { FieldValueMap } from '@platform/field';
import { decodeFieldValueKey } from '@platform/ui/form-occurrences';

/** Forms permits only stable form metadata and literal schema field references. */
export function compileFormTextTemplate(source: string, fieldKeys?: ReadonlySet<string>): readonly TextTemplateNode[] {
  return compileTextTemplateSource(source, { paths: ['form.name', 'form.id'], lookupHelpers: { field: fieldKeys } });
}

export function renderFormTextTemplate(source: string, form: { id: string; name: string }, values: FieldValueMap, maximumOutputLength: number): string {
  const nodes = compileFormTextTemplate(source);
  const entries = Object.entries(values).map(([valueKey, value]) => ({ ...decodeFieldValueKey(valueKey), value })).sort((left, right) => left.occurrencePath.join('/').localeCompare(right.occurrencePath.join('/')));
  return renderTextTemplate(nodes, {
    values: { 'form.name': form.name, 'form.id': form.id },
    helpers: { field: (key) => entries.filter((entry) => entry.fieldKey === key).flatMap(({ value }) => Array.isArray(value) ? value : [value]).filter((value) => value !== null && value !== undefined).map(String).join(', ') },
    maximumOutputLength,
  });
}
