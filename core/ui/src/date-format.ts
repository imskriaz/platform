const mediumDateTimeFormatter = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export function formatMediumDate(value: string, fallback = 'Unavailable', locale = 'en', timeZone = 'UTC'): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? fallback
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(date);
}

export function formatMediumDateTime(value: string, fallback = 'Unavailable', locale = 'en', timeZone = 'UTC'): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? fallback
    : locale === 'en' && timeZone === 'UTC'
      ? mediumDateTimeFormatter.format(date)
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date);
}
