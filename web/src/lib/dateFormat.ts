const mediumDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const mediumDateTimeFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function formatMediumDate(value: string, fallback = 'Unavailable'): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? fallback : mediumDateFormatter.format(date);
}

export function formatMediumDateTime(value: string, fallback = 'Unavailable'): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? fallback : mediumDateTimeFormatter.format(date);
}
