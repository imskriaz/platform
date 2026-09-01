export function memberInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/u).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toLocaleUpperCase() ?? '').join('') || '?';
}
