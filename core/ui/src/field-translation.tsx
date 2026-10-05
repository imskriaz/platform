import * as React from 'react';

export const FieldTranslationContext = React.createContext<(message: string) => string>((message) => message);

export function useFieldTranslation() {
  return React.useContext(FieldTranslationContext);
}

export function FieldTranslationProvider({ translate, children }: { translate: (message: string) => string; children: React.ReactNode }) {
  return <FieldTranslationContext.Provider value={translate}>{children}</FieldTranslationContext.Provider>;
}

export function formatFieldMessage(message: string, values: Readonly<Record<string, string | number>>) {
  return message.replace(/\{([^{}]+)\}/gu, (token, key: string) => values[key] === undefined ? token : String(values[key]));
}
