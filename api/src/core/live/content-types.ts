export type LiveContentScope = Readonly<{ networkId: string; siteId: string }>;
export type LiveContentSource = LiveContentScope & Readonly<{ postId: string | null }>;
export type LiveContentTargetResolver = (
  sources: readonly LiveContentSource[], scopes: readonly LiveContentScope[], signal: AbortSignal,
) => Promise<readonly LiveContentScope[]>;
