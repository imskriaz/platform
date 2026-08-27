export function formatNotificationTime(value: string, now?: number): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return 'Recently';
  if (now === undefined) {
    return new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(timestamp));
  }
  const elapsedMinutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  if (elapsedMinutes < 1) return 'Just now';
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays < 7) return `${elapsedDays}d ago`;
  return new Intl.DateTimeFormat('en', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(new Date(timestamp));
}
