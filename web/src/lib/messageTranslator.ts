import type { LanguageMessageCatalog } from '@platform/api-client';
import { compileGettextPluralForms } from '@platform/i18n';

export type MessageValues = Readonly<Record<string, string | number>>;
export type MessageOptions = Readonly<{
  context?: string;
  count?: number;
  plural?: string;
}>;
export type MessageTranslator = (
  message: string,
  values?: MessageValues,
  options?: MessageOptions,
) => string;

export function messageTranslator(
  catalog?: LanguageMessageCatalog,
): MessageTranslator {
  const selectPlural = pluralSelector(catalog?.plural_forms);
  return (message, values, options) => {
    const pluralized = options?.plural !== undefined && options.count !== undefined;
    const source = pluralized ? `${message}\0${options.plural}` : message;
    const key = options?.context ? `${options.context}\u0004${source}` : source;
    const translations = catalog?.messages[key];
    const selected = pluralized
      ? translations?.[selectPlural(options.count!)] || (options.count === 1 ? message : options.plural!)
      : translations?.[0] || message;
    const interpolationValues = options?.count === undefined
      ? values
      : { ...values, count: options.count };
    return interpolate(selected, interpolationValues);
  };
}

function pluralSelector(pluralForms: string | undefined): (count: number) => number {
  if (!pluralForms) return (count) => count === 1 ? 0 : 1;
  try {
    return compileGettextPluralForms(pluralForms).select;
  } catch {
    return (count) => count === 1 ? 0 : 1;
  }
}

function interpolate(message: string, values?: MessageValues): string {
  if (!values) return message;
  return message.replace(/\{([a-z][a-z0-9_]*)\}/giu, (match, key: string) => (
    Object.hasOwn(values, key) ? String(values[key]) : match
  ));
}
