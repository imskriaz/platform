import type { MessageTranslator } from '../../lib/messageTranslator';

export function formatNotificationTime(value: string, locale: string, translate: MessageTranslator, now?: number): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return translate('Recently');
  if (now === undefined) {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(timestamp));
  }
  const elapsedMinutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  if (elapsedMinutes < 1) return translate('Just now');
  const number = new Intl.NumberFormat(locale);
  if (elapsedMinutes < 60) return translate('{count}m ago', { count: number.format(elapsedMinutes) });
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return translate('{count}h ago', { count: number.format(elapsedHours) });
  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays < 7) return translate('{count}d ago', { count: number.format(elapsedDays) });
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(new Date(timestamp));
}
