/** Convert an owned page module into its canonical browser route. */
export function pageRoutePath(modulePath: string): string {
  const path = modulePath.replace(/^\.\/app\//u, '').replace(/\/?page\.tsx$/u, '');
  return path.split('/').filter(Boolean).map((part) => {
    if (/^\[\.\.\.[^\]]+\]$/u.test(part)) return '*';
    if (/^\[[^\]]+\]$/u.test(part)) return `:${part.slice(1, -1)}`;
    return part;
  }).join('/');
}
