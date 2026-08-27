export type MessageValues = Readonly<Record<string, string | number>>;
export type MessageTranslator = (message: string, values?: MessageValues) => string;

export function messageTranslator(
  messages: Readonly<Record<string, string>> = {},
): MessageTranslator {
  return (message, values) => interpolate(messages[message] ?? message, values);
}

function interpolate(message: string, values?: MessageValues): string {
  if (!values) return message;
  return message.replace(/\{([a-z][a-z0-9_]*)\}/giu, (match, key: string) => (
    Object.hasOwn(values, key) ? String(values[key]) : match
  ));
}
