import { compileTextTemplateSource, renderTextTemplate, type TextTemplateNode } from '@platform/extensions/theme-template-parser';
import type { FieldValueMap } from '@platform/field';

/** Forms owns its tag vocabulary; Core owns parsing and bounded text rendering. */
export function compileFormText(source: string, fields?: ReadonlySet<string>): readonly TextTemplateNode[] {
  return compileTextTemplateSource(source, { paths: ['form.name', 'form.id'], lookupHelpers: { field: fields } });
}

export function renderFormText(source: string, form: Readonly<{ id: string; name: string }>, fields: ReadonlySet<string>, values: FieldValueMap, maximumOutputLength: number): string {
  return renderTextTemplate(compileFormText(source, fields), {
    maximumOutputLength,
    values: { 'form.name': form.name, 'form.id': form.id },
    helpers: { field: (key) => {
      const value = typeof key === 'string' && Object.hasOwn(values, key) ? values[key] : undefined;
      return Array.isArray(value) ? value.filter((item) => item !== null && item !== undefined).join(', ') : value;
    } },
  });
}
