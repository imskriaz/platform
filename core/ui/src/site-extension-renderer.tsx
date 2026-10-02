"use client";

import * as React from "react";
import type {
  SiteExtensionRegistry,
  SiteThemeRegion,
  ThemeExtensionContext,
} from "./site-theme";

class ContributionBoundary extends React.Component<
  { contributionKey: string; resetKey?: unknown; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    console.error(
      `Frontend contribution ${this.props.contributionKey} could not render.`,
    );
  }

  componentDidUpdate(previous: Readonly<{ contributionKey: string; resetKey?: unknown; children: React.ReactNode }>) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ThemeRegion({
  registry,
  region,
  context,
}: {
  registry: SiteExtensionRegistry;
  region: SiteThemeRegion;
  context: ThemeExtensionContext;
}) {
  return (
    <>
      {registry.regions(region).map(({ key, render: Render }) => (
        <ContributionBoundary key={key} contributionKey={key} resetKey={Render}>
          <Render context={context} />
        </ContributionBoundary>
      ))}
    </>
  );
}

export function ThemeWidgetArea({
  registry,
  sidebarId,
  context,
}: {
  registry: SiteExtensionRegistry;
  sidebarId: string;
  context: ThemeExtensionContext;
}) {
  return (
    <>
      <ThemeRegion
        context={context}
        registry={registry}
        region="dynamic_sidebar_before"
      />
      {registry.widgets(sidebarId).map(({ key, placement, render: Render }) => (
        <ContributionBoundary key={placement?.placement_id ?? key} contributionKey={key} resetKey={Render}>
          <div className="contents" data-widget-placement={placement?.placement_id}>
            <Render context={context} placement={placement} />
          </div>
        </ContributionBoundary>
      ))}
      <ThemeRegion
        context={context}
        registry={registry}
        region="dynamic_sidebar_after"
      />
    </>
  );
}

export function renderShortcodes(
  content: string,
  registry: SiteExtensionRegistry,
  context: ThemeExtensionContext,
  allowedTags?: readonly string[],
): React.ReactNode {
  if (content.length > 20_000) return content;
  const parts: React.ReactNode[] = [];
  const allowed = allowedTags ? new Set(allowedTags) : undefined;
  const pattern =
    /\[([a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63})([^\]]*?)(?:\/)?\](?:([\s\S]*?)\[\/\1\])?/gu;
  let cursor = 0;
  let matchCount = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    matchCount += 1;
    if (matchCount > 32) break;
    if (match.index > cursor) parts.push(content.slice(cursor, match.index));
    const shortcode = registry.shortcode(match[1]);
    const attributes = parseShortcodeAttributes(match[2]);
    if (!shortcode || !attributes || (allowed && !allowed.has(match[1]))) {
      parts.push(match[0]);
    } else {
      const Render = shortcode.render;
      parts.push(
        <ContributionBoundary key={`${match.index}:${match[1]}`} contributionKey={match[1]} resetKey={Render}>
          <Render
            attributes={attributes}
            context={context}
          >
            {match[3] ?? null}
          </Render>
        </ContributionBoundary>,
      );
    }
    cursor = pattern.lastIndex;
  }
  if (cursor < content.length) parts.push(content.slice(cursor));
  return parts.length === 0 ? content : parts;
}

export const do_shortcode = renderShortcodes;

export function shortcode_exists(
  tag: string,
  registry: SiteExtensionRegistry,
): boolean {
  return registry.shortcode(tag) !== undefined;
}

export function has_shortcode(content: string, tag: string): boolean {
  if (content.length > 20_000) return false;
  return new RegExp(`\\[${escapeRegExp(tag)}(?:\\s[^\\]]*)?\\/?\\]`, "u").test(content);
}

export function get_shortcode_tags(
  registry: SiteExtensionRegistry,
): readonly string[] {
  return registry.shortcodeTags();
}

export function shortcode_atts(
  defaults: Readonly<Record<string, string>>,
  supplied: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  return Object.freeze(
    Object.fromEntries(
      Object.keys(defaults).map((key) => [key, supplied[key] ?? defaults[key]]),
    ),
  );
}

export function strip_shortcodes(
  content: string,
  registry: SiteExtensionRegistry,
  tags?: readonly string[],
): string {
  if (content.length > 20_000) return content;
  const allowed = tags ? new Set(tags) : undefined;
  return content.replace(
    /\[([a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63})(?:\s[^\]]*)?(?:\/\]|\][\s\S]*?\[\/\1\])/gu,
    (full, tag: string) => registry.shortcode(tag) && (!allowed || allowed.has(tag)) ? "" : full,
  );
}

function parseShortcodeAttributes(
  source: string,
): Readonly<Record<string, string>> | undefined {
  const attributes: Record<string, string> = Object.create(null) as Record<string, string>;
  const pattern =
    /\s*([a-z][a-z0-9_-]{0,31})=(?:"([^"]{0,512})"|'([^']{0,512})'|([^\s"']{1,512}))(?=\s|$)/iy;
  let count = 0;
  const input = source.trim();
  while (pattern.lastIndex < input.length) {
    const match = pattern.exec(input);
    if (!match || ++count > 32 || Object.hasOwn(attributes, match[1].toLowerCase())) return undefined;
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return Object.freeze(attributes);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
