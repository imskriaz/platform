import * as React from "react";
import type { ReactNode } from "react";
import {
  ChevronDown,
  Home as HomeIcon,
  Menu,
  Network as NetworkIcon,
} from "lucide-react";
import { createTemplateRegistry, publicFormAdapter } from "@platform/ui";
import {
  SITE_THEME_SLOT_API_VERSION,
  type SiteThemeDefinition,
  type ThemeLink,
  type ThemeNavigationItem,
  type ThemePostSummary,
  type ThemePublicHomeContent,
  type ThemeSite,
  type ThemeSiteOption,
  type ThemeSurface,
  type ThemeAreaNodes,
} from "@platform/ui/site-theme";
import communityThemeManifest from "../manifest.json" with { type: "json" };
import { communityBlockTheme } from "./block-theme.tsx";
import { DEFAULT_THEME_MENU_LOCATIONS, DEFAULT_THEME_WIDGET_AREAS } from '@platform/extensions/theme-layout';

const menuLocations = DEFAULT_THEME_MENU_LOCATIONS;
const widgetAreas = DEFAULT_THEME_WIDGET_AREAS;
const templates = createTemplateRegistry({
  templates: {
    card: `<article class="site-card min-w-0 [overflow-wrap:anywhere] p-[var(--site-card-padding)]">
      @if(hasEyebrow)<div class="text-[11px] font-bold uppercase tracking-[0.13em] text-[var(--site-link)]">@slot('eyebrow')</div>@endif
      <h2 class="mt-2 text-base font-bold text-[var(--site-text)]">@slot('title')</h2>
      @if(hasDescription)<div class="mt-2 line-clamp-5 text-sm leading-6 text-[var(--site-muted-text)]">@slot('description')</div>@endif
      @if(hasMetadata)<div class="mt-3 border-t border-[var(--site-border)] pt-3 text-xs text-[var(--site-muted-text)]">@slot('metadata')</div>@endif
    </article>`,
    pagination: `<nav aria-label="Pagination" class="site-card mt-[var(--site-component-gap)] flex flex-wrap items-center justify-between gap-[var(--site-component-gap)] p-[var(--site-card-padding)] text-sm text-[var(--site-muted-text)]">
      <span class="mr-auto">@slot('label')</span>@slot('previous')@slot('next')
    </nav>`,
  },
  slots: {
    eyebrow: 'optional',
    title: 'optional',
    description: 'optional',
    metadata: 'optional',
    label: 'optional',
    previous: 'optional',
    next: 'optional',
  },
});

function Root({
  children,
  surface,
}: {
  children: ReactNode;
  surface: ThemeSurface;
}) {
  return (
    <div
      className="site-theme-community flex min-h-screen flex-col bg-[var(--site-background)] text-[var(--site-text)]"
      data-site-surface={surface}
      data-site-theme={communityThemeManifest.key}
    >
      {children}
    </div>
  );
}

function Header(props: {
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
  surface: ThemeSurface;
  activePath: string;
  navigation: readonly ThemeNavigationItem[];
  renderNavigation?: (items: readonly ThemeNavigationItem[]) => ReactNode;
  userDisplayName?: string;
  notification?: ReactNode;
  search?: ReactNode;
  logoutPending: boolean;
  onLogout: () => void;
  Link: ThemeLink;
  areas?: ThemeAreaNodes;
}) {
  return props.surface === "member" ? (
    <MemberHeader {...props} />
  ) : (
    <PublicHeader {...props} />
  );
}

function PublicHeader({
  site,
  activePath,
  navigation,
  renderNavigation,
  userDisplayName,
  Link,
  areas,
}: Parameters<typeof Header>[0]) {
  const items = visibleNavigation(navigation, "public").filter(
    (item) => item.slot === "primary",
  );
  return (
    <header className="site-navigation sticky top-0 z-40 border-b border-[var(--site-border)] bg-[var(--site-surface)] backdrop-blur">
      <div className="mx-auto flex min-h-[var(--site-header-height)] w-full max-w-[var(--site-wide-width)] items-center gap-[var(--site-component-gap)] px-[var(--site-page-gutter)]">
        <Brand Link={Link} site={site} tone="public" />
        <nav
          data-site-navigation="primary"
          aria-label="Site navigation"
          className="ml-auto hidden items-stretch self-stretch md:flex"
        >
          {renderNavigation?.(items) ?? items.map((item) => (
            <Link
              key={item.key}
              data-site-navigation={item.slot}
              href={item.href}
              aria-current={
                pathIsActive(activePath, item.href) ? "page" : undefined
              }
              className={`inline-flex min-w-20 items-center justify-center border-b-2 px-3 text-sm font-semibold transition-colors ${pathIsActive(activePath, item.href) ? "border-[var(--site-secondary)] text-[var(--site-link)]" : "border-transparent text-[var(--site-muted-text)] hover:text-[var(--site-text)]"}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {userDisplayName ? (
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-2 rounded-[var(--site-control-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] px-3 text-sm font-semibold text-[var(--site-text)]"
            >
              <Avatar name={userDisplayName} />
              <span className="hidden sm:inline">Member area</span>
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-10 items-center whitespace-nowrap px-2 text-sm font-semibold text-[var(--site-text)]"
            >
              Sign in
            </Link>
          )}
          <details className="relative md:hidden">
            <summary
              className="grid size-10 cursor-pointer list-none place-items-center rounded-[var(--site-control-radius)] border border-[var(--site-border)] text-[var(--site-text)]"
              aria-label="Open site menu"
            >
              <Menu className="size-5" aria-hidden="true" />
            </summary>
            <nav
              data-site-navigation="primary"
              className="absolute right-0 top-12 w-[var(--site-menu-width)] rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] p-2 shadow-xl"
              aria-label="Mobile site navigation"
            >
              {renderNavigation?.(items) ?? items.map((item) => (
                <Link
                  key={item.key}
                  data-site-navigation={item.slot}
                  href={item.href}
                  className="block rounded-[var(--site-control-radius)] px-3 py-2.5 text-sm font-semibold text-[var(--site-text)] hover:bg-[var(--site-background)]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
      {areas?.['header.primary']}
      {areas?.['header.secondary']}
    </header>
  );
}

function MemberHeader({
  site,
  sites,
  activePath,
  navigation,
  renderNavigation,
  userDisplayName,
  notification,
  search,
  logoutPending,
  onLogout,
  Link,
  areas,
}: Parameters<typeof Header>[0]) {
  const items = visibleNavigation(navigation, "member");
  const primaryItems = items.filter(
    (item) => item.slot === "primary" || item.slot === "network",
  );
  const specialItems = items.filter((item) => item.slot === "special");
  const activeNetwork = networkDestination(items, activePath);
  return (
    <header className="site-navigation sticky top-0 z-40 border-b border-[var(--site-border)] bg-[var(--site-surface)] text-[var(--site-text)] shadow-sm">
      <div className="bg-[var(--site-surface)]">
        <div className="mx-auto flex flex-wrap min-h-[var(--site-header-height)] w-full max-w-[var(--site-wide-width)] items-center gap-[var(--site-component-gap)] px-[var(--site-page-gutter)]">
          <Brand Link={Link} site={site} tone="member" compact />
          <SiteSwitcher site={site} sites={sites} />
          <div className="hidden min-w-[var(--site-navigation-width)] max-w-[var(--site-search-width)] flex-1 md:flex">
            {search}
          </div>
          <div className="min-w-0 flex-1 md:hidden" />
          <nav
            data-site-navigation="primary"
            aria-label="Member navigation"
            className="ml-auto hidden h-full items-stretch sm:flex"
          >
            {renderNavigation?.(primaryItems) ?? primaryItems.map((item) => (
              <MemberNavLink
                key={item.key}
                activePath={activePath}
                item={item}
                Link={Link}
              />
            ))}
          </nav>
          <div className="flex items-center gap-1 border-l border-[var(--site-border)] pl-2">
            {notification && (
              <div className="grid size-9 place-items-center">
                {notification}
              </div>
            )}
            <details className="group relative">
              <summary
                className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-[var(--site-control-radius)] px-1.5 hover:bg-[var(--site-background)]"
                aria-label="Open account menu"
              >
                <Avatar name={userDisplayName ?? site.siteName} />
                <ChevronDown
                  className="size-3.5 text-[var(--site-muted-text)]"
                  aria-hidden="true"
                />
              </summary>
              <div className="absolute right-0 top-12 w-[var(--site-menu-width)] rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] p-2 text-[var(--site-text)] shadow-xl">
                <div className="flex items-center gap-3 border-b border-[var(--site-border)] p-2.5">
                  <Avatar name={userDisplayName ?? site.siteName} large />
                  <div className="min-w-0">
                    <strong className="block truncate text-sm">
                      {userDisplayName ?? "Member"}
                    </strong>
                    <span className="text-xs text-[var(--site-muted-text)]">
                      View your account
                    </span>
                  </div>
                </div>
                <button
                  className="mt-1 w-full rounded-[var(--site-control-radius)] px-3 py-2 text-left text-sm font-semibold text-[var(--site-muted-text)] hover:bg-[var(--site-background)] disabled:opacity-60"
                  disabled={logoutPending}
                  type="button"
                  onClick={onLogout}
                >
                  Sign out
                </button>
              </div>
            </details>
            {specialItems.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className="site-primary-action hidden items-center font-bold lg:inline-flex"
              >
                {item.label}
              </Link>
            ))}
            <details className="relative sm:hidden">
              <summary
                className="grid size-10 cursor-pointer list-none place-items-center rounded-[var(--site-control-radius)] hover:bg-[var(--site-background)]"
                aria-label="Open member menu"
              >
                <Menu className="size-5 text-[var(--site-text)]" aria-hidden="true" />
              </summary>
              <nav
                className="absolute right-0 top-12 w-[var(--site-menu-width)] rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] p-2 shadow-xl"
                aria-label="Mobile member navigation"
              >
                {renderNavigation?.(primaryItems) ?? primaryItems.map((item) => (
                  <NestedMobileItem key={item.key} item={item} Link={Link} />
                ))}
              </nav>
            </details>
          </div>
        </div>
      </div>
      {activeNetwork && (
        <div className="border-b border-[var(--site-border)] bg-[var(--site-surface)] text-[var(--site-text)]">
          <div className="mx-auto flex h-11 w-full max-w-[var(--site-wide-width)] items-center gap-[var(--site-component-gap)] px-[var(--site-page-gutter)]">
            <details className="relative">
              <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-[var(--site-control-radius)] px-2 text-sm font-bold text-[var(--site-text)] hover:bg-[var(--site-background)]">
                {activeNetwork.label}
                <ChevronDown className="size-4" aria-hidden="true" />
              </summary>
                <div className="absolute left-0 top-10 w-[var(--site-menu-width)] rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] p-2 shadow-xl">
                {flattenNetworkItems(items).map((item) => (
                  <Link
                    key={item.key}
                    data-site-navigation="network"
                    href={item.href}
                    aria-current={
                      pathIsActive(activePath, item.href) ? "page" : undefined
                    }
                    className="block rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-semibold hover:bg-[var(--site-background)]"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </details>
            <span className="truncate text-xs text-[var(--site-muted-text)]">
              {activeNetwork.href === "/directory"
                ? "People in this Network"
                : `Browse ${activeNetwork.label.toLowerCase()}`}
            </span>
            <div className="ml-auto flex min-w-0 max-w-[var(--site-search-width)] flex-1 md:hidden">
              {search}
            </div>
          </div>
        </div>
      )}
      {areas?.['header.primary']}
      {areas?.['header.secondary']}
    </header>
  );
}

function Brand({
  Link,
  site,
  tone,
  compact = false,
}: {
  Link: ThemeLink;
  site: ThemeSite;
  tone: "public" | "member";
  compact?: boolean;
}) {
  return (
    <Link
      href="/"
      className={`flex min-w-0 items-center gap-2.5 ${compact ? "max-w-[min(100%,calc(var(--site-navigation-width)*0.8))] flex-[1_0_calc(var(--site-navigation-width)*0.8)]" : "max-w-[var(--site-navigation-width)]"}`}
    >
      <span data-site-brand="logo"
        className={`grid shrink-0 place-items-center overflow-hidden rounded-[var(--site-control-radius)] font-black ${compact ? "size-9 text-[11px]" : "size-10 text-xs"} bg-[var(--site-primary)] text-[var(--site-on-primary)]`}
      >
        {site.iconUrl ? (
          <img alt="" className="size-full object-cover" src={site.iconUrl} />
        ) : (
          initials(site.siteName)
        )}
      </span>
      <span data-site-brand="details" className="block min-w-0 flex-1">
        <strong className="block truncate text-sm leading-4">
          {site.siteName}
        </strong>
        {(!compact || site.tagline) && (
          <span
            className={`mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[0.16em] ${site.tagline ? 'block' : 'hidden sm:block'} ${tone === "member" ? "text-[var(--site-muted-text)]" : "text-[var(--site-secondary)]"}`}
          >
            {site.tagline || site.networkName}
          </span>
        )}
      </span>
    </Link>
  );
}

function SiteSwitcher({
  site,
  sites,
}: {
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
}) {
  return (
    <details className="relative">
      <summary aria-label="Switch Site" className="flex min-h-9 max-w-[calc(var(--site-navigation-width)*0.9)] cursor-pointer list-none items-center gap-1 rounded-[var(--site-control-radius)] border border-[var(--site-border)] bg-[var(--site-background)] px-2 text-xs font-semibold text-[var(--site-text)] hover:border-[var(--site-primary)]">
        <span className="truncate sm:hidden">Sites</span>
        <span className="hidden truncate sm:inline">Switch Site</span>
        <ChevronDown
          className="size-3.5 shrink-0 text-[var(--site-muted-text)]"
          aria-hidden="true"
        />
      </summary>
      <div className="absolute left-0 top-11 w-[var(--site-menu-width)] rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] p-2 text-[var(--site-text)] shadow-xl">
        <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--site-muted-text)]">
          Switch Site
        </p>
        {sites.map((option) => (
          <a
            key={option.id}
            href={option.href}
            aria-current={option.active ? "page" : undefined}
            className={`block rounded-[var(--site-control-radius)] px-3 py-2 ${option.active ? "bg-[var(--site-background)] text-[var(--site-link)]" : "hover:bg-[var(--site-background)]"}`}
          >
            <strong className="block truncate text-sm">{option.name}</strong>
            <span className="block truncate text-xs text-[var(--site-muted-text)]">
              {option.networkName}
            </span>
          </a>
        ))}
      </div>
    </details>
  );
}

function MemberNavLink({
  item,
  activePath,
  Link,
}: {
  item: ThemeNavigationItem;
  activePath: string;
  Link: ThemeLink;
}) {
  const active =
    pathIsActive(activePath, item.href) ||
    item.children?.some((child) => pathIsActive(activePath, child.href));
  const Icon = item.key === "core.home" ? HomeIcon : NetworkIcon;
  return (
    <Link
      data-site-navigation={item.slot}
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-w-20 flex-col items-center justify-center border-b-2 px-2 text-[11px] font-semibold ${active ? "border-[var(--site-link)] text-[var(--site-link)]" : "border-transparent text-[var(--site-muted-text)] hover:text-[var(--site-text)]"}`}
    >
      <Icon className="mb-0.5 size-[19px]" aria-hidden="true" />
      {item.label}
    </Link>
  );
}

function NestedMobileItem({
  item,
  Link,
}: {
  item: ThemeNavigationItem;
  Link: ThemeLink;
}) {
  if (!item.children?.length)
    return (
      <Link
        data-site-navigation={item.slot}
        href={item.href}
        className="block rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-semibold hover:bg-[var(--site-background)]"
      >
        {item.label}
      </Link>
    );
  return (
    <details data-site-navigation={item.slot}>
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-semibold hover:bg-[var(--site-background)]">
        {item.label}
        <ChevronDown className="size-4" />
      </summary>
      <div className="ml-2 border-l border-[var(--site-border)] pl-2">
        {item.children.map((child) => (
          <Link
            key={child.key}
            data-site-navigation={child.slot}
            href={child.href}
            className="block rounded-[var(--site-control-radius)] px-3 py-2 text-sm text-[var(--site-muted-text)] hover:bg-[var(--site-background)]"
          >
            {child.label}
          </Link>
        ))}
      </div>
    </details>
  );
}

function Footer({
  site,
  surface,
  widgets,
  privacyLink,
  areas,
}: {
  site: ThemeSite;
  surface: ThemeSurface;
  widgets?: ReactNode;
  privacyLink?: ReactNode;
  areas?: ThemeAreaNodes;
}) {
  if (surface === "member")
    return (
      <footer className="mt-auto border-t border-[var(--site-border)] bg-[var(--site-surface)] px-4 py-5 text-center text-xs text-[var(--site-muted-text)]">
        {widgets}
        <FooterAreaGrid areas={areas} />
        {site.siteName} · Powered by Platform{privacyLink && <> · {privacyLink}</>}
      </footer>
    );
  return (
    <footer className="mt-auto bg-[var(--site-primary)] px-4 py-10 text-center text-sm text-[var(--site-on-primary)]/70">
      {widgets}
      <FooterAreaGrid areas={areas} />
      <strong className="block text-[var(--site-on-primary)]">{site.siteName}</strong>
      <span className="mt-1 block">Connected through {site.networkName}</span>
      {privacyLink && <span className="mt-2 block underline">{privacyLink}</span>}
    </footer>
  );
}

function FooterAreaGrid({ areas }: { areas?: ThemeAreaNodes }) {
  const columns = ['footer.column.1', 'footer.column.2', 'footer.column.3', 'footer.column.4'];
  if (!columns.some((area) => React.Children.toArray(areas?.[area]).length > 0)) return null;
  return <div className="mx-auto grid w-full max-w-[var(--site-content-width)] grid-cols-1 gap-[var(--site-component-gap)] px-[var(--site-page-gutter)] sm:grid-cols-2 lg:grid-cols-4">{columns.map((area) => <div key={area}>{areas?.[area]}</div>)}</div>;
}

function Home(props: {
  site: ThemeSite;
  surface: ThemeSurface;
  viewerDisplayName?: string;
  navigation: readonly ThemeNavigationItem[];
  posts: readonly ThemePostSummary[];
  postsState: ReactNode;
  publicContent: ThemePublicHomeContent;
  Link: ThemeLink;
  rightRail?: ReactNode;
  areas?: ThemeAreaNodes;
}) {
  return props.surface === "member" ? (
    <MemberHome {...props} />
  ) : (
    <PublicHome {...props} />
  );
}

function PublicHome({
  posts,
  postsState,
  publicContent,
  Link,
}: Parameters<typeof Home>[0]) {
  return (
    <main>
      <section className="border-b border-[var(--site-border)] bg-[var(--site-background)]">
        {publicContent.coverUrl && <img data-site-cover src={publicContent.coverUrl} alt="" className="mx-auto aspect-[16/5] w-full max-w-[var(--site-wide-width)] object-cover" />}
        <div className="mx-auto grid max-w-[var(--site-content-width)] gap-[var(--site-section-gap)] px-[var(--site-page-gutter)] py-[var(--site-section-gap)] lg:grid-cols-[minmax(0,1.35fr)_minmax(var(--site-navigation-width),0.65fr)]">
          <div className="self-center">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[var(--site-secondary)]">
              {publicContent.eyebrow}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-[-0.035em] text-[var(--site-text)] sm:text-5xl">
              {publicContent.title}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--site-muted-text)]">
              {publicContent.description}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href={publicContent.primaryAction.href}
                className="site-primary-action inline-flex items-center font-bold"
              >
                {publicContent.primaryAction.label}
              </Link>
              {publicContent.secondaryAction.href !== publicContent.primaryAction.href && (
                <Link
                  href={publicContent.secondaryAction.href}
                  className="inline-flex min-h-11 items-center rounded-[var(--site-control-radius)] border border-[var(--site-link)] bg-[var(--site-surface)] px-5 text-sm font-bold text-[var(--site-link)]"
                >
                  {publicContent.secondaryAction.label}
                </Link>
              )}
            </div>
          </div>
          <div className="site-card !bg-[var(--site-primary)] !text-[var(--site-on-primary)] p-[var(--site-card-padding)]">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--site-secondary)]">
              {publicContent.featureEyebrow}
            </p>
            <h2 className="mt-3 text-2xl font-bold">
              {publicContent.featureTitle}
            </h2>
            <p className="mt-8 border-t border-[var(--site-on-primary)]/15 pt-4 text-sm leading-6 text-[var(--site-on-primary)]/70">
              {publicContent.featureDescription}
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto w-full max-w-[var(--site-content-width)] px-[var(--site-page-gutter)] py-[var(--site-section-gap)]">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--site-secondary)]">
              {publicContent.updatesEyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-black text-[var(--site-text)]">
              {publicContent.updatesTitle}
            </h2>
          </div>
          <Link
            href={publicContent.updatesAction.href}
            className="text-sm font-bold text-[var(--site-link)] hover:underline"
          >
            {publicContent.updatesAction.label}
          </Link>
        </div>
        {postsState}
        {posts.length > 0 && (
          <Collection>
            {posts.map((post) => (
              <Card
                key={post.id}
                eyebrow={post.type}
                title={post.title}
                description={post.body}
                metadata={post.publishedLabel || post.status}
              />
            ))}
          </Collection>
        )}
      </section>
    </main>
  );
}

function MemberHome({
  site,
  publicContent,
  viewerDisplayName,
  navigation,
  posts,
  postsState,
  Link,
  rightRail,
  areas,
}: Parameters<typeof Home>[0]) {
  const items = visibleNavigation(navigation, "member");
  return (
    <main className="mx-auto min-w-0 grid w-full max-w-[var(--site-wide-width)] grid-cols-1 flex-1 items-start gap-[var(--site-component-gap)] px-[var(--site-page-gutter)] py-[var(--site-section-gap)] lg:grid-cols-[var(--site-navigation-width)_minmax(0,1fr)_var(--site-navigation-width)]">
      {publicContent.coverUrl && <img data-site-cover src={publicContent.coverUrl} alt="" className="col-span-full aspect-[16/5] w-full object-cover" />}
      <aside
        className="hidden space-y-3 lg:sticky lg:top-[4.5rem] lg:block"
        aria-label="Member shortcuts"
      >
        <section className="site-card overflow-hidden">
          <div className="h-14 bg-[var(--site-primary)]" />
          <div className="px-4 pb-4 text-center">
            <div className="-mt-7 flex justify-center">
              <Avatar name={viewerDisplayName ?? site.siteName} extraLarge />
            </div>
            <strong className="mt-2 block text-sm">
              {viewerDisplayName ?? "Member"}
            </strong>
            <span className="mt-1 block text-xs text-[var(--site-muted-text)]">
              {site.siteName}
            </span>
          </div>
        </section>
        <nav
          className="site-card p-2"
          aria-label="Member menu"
        >
          {items.map((item) =>
            item.children?.length ? (
              <details key={item.key}>
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-semibold hover:bg-[var(--site-background)]">
                  <span className="flex items-center gap-2">
                    <NetworkIcon className="size-4 text-[var(--site-muted-text)]" />
                    {item.label}
                  </span>
                  <ChevronDown className="size-4 text-[var(--site-muted-text)]" />
                </summary>
                <div className="ml-5 border-l border-[var(--site-border)] pl-2">
                  {item.children.map((child) => (
                    <Link
                      key={child.key}
                      href={child.href}
                      className="block rounded-[var(--site-control-radius)] px-2 py-1.5 text-sm text-[var(--site-muted-text)] hover:bg-[var(--site-background)] hover:text-[var(--site-link)]"
                    >
                      {child.label}
                    </Link>
                  ))}
                </div>
              </details>
            ) : (
              <Link
                key={item.key}
                href={item.href}
                className="flex items-center gap-2 rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-semibold hover:bg-[var(--site-background)]"
              >
                <HomeIcon className="size-4 text-[var(--site-muted-text)]" />
                {item.label}
              </Link>
            ),
          )}
        </nav>
        {areas?.['sidebar.primary']}
      </aside>
      <section className="min-w-0" aria-label="Home feed">
        <details className="site-card mb-3 lg:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 text-sm font-bold">
            <Avatar name={viewerDisplayName ?? site.siteName} />
            <span className="min-w-0 flex-1 truncate">
              {viewerDisplayName ?? "Member"}
            </span>
            <ChevronDown className="size-4 text-[var(--site-muted-text)]" aria-hidden="true" />
          </summary>
          <nav className="border-t border-[var(--site-border)] p-2" aria-label="Member menu">
            {items.map((item) => (
              <NestedMobileItem key={item.key} item={item} Link={Link} />
            ))}
          </nav>
        </details>
        <div className="site-card mb-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Avatar name={viewerDisplayName ?? site.siteName} />
            <div>
              <h1 className="text-sm font-bold">Home</h1>
              <p className="text-xs text-[var(--site-muted-text)]">
                Updates from your Site and Network
              </p>
            </div>
          </div>
        </div>
        {postsState}
        <div className="space-y-3">
          {posts.map((post) => (
            <article
              key={post.id}
              className="site-card min-w-0 [overflow-wrap:anywhere] overflow-hidden transition-shadow hover:shadow-[var(--site-card-shadow)]"
            >
              <div className="flex items-start gap-3 px-4 pt-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-[var(--site-control-radius)] bg-[var(--site-primary)] text-xs font-black text-[var(--site-on-primary)]">
                  {initials(site.siteName)}
                </span>
                <div className="min-w-0">
                  <strong className="block truncate text-sm">
                    {site.siteName}
                  </strong>
                  <span className="block text-xs text-[var(--site-muted-text)]">
                    {post.publishedLabel || post.status}
                  </span>
                </div>
              </div>
              <div className="px-4 py-3">
                <h2 className="text-base font-bold text-[var(--site-text)]">
                  {post.title}
                </h2>
                <p className="mt-2 line-clamp-5 whitespace-pre-wrap text-sm leading-6 text-[var(--site-muted-text)]">
                  {post.body}
                </p>
              </div>
              <div className="border-t border-[var(--site-border)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--site-muted-text)]">
                {post.type}
              </div>
            </article>
          ))}
        </div>
      </section>
      <aside
        className="hidden space-y-3 lg:sticky lg:top-[4.5rem] lg:block"
        aria-label="Important information"
      >
        {rightRail}
      </aside>
    </main>
  );
}

function Page({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto min-w-0 w-full max-w-[var(--site-content-width)] flex-1 [overflow-wrap:anywhere] px-[var(--site-page-gutter)] py-[var(--site-section-gap)]">
      <header className="site-card mb-[var(--site-component-gap)] flex flex-wrap items-end justify-between gap-[var(--site-component-gap)] p-[var(--site-card-padding)]">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--site-text)]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-sm text-[var(--site-muted-text)]">{description}</p>
          )}
        </div>
        {action}
      </header>
      {children}
    </main>
  );
}

function Collection({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>
  );
}

function Card({
  eyebrow,
  title,
  description,
  metadata,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  metadata?: ReactNode;
}) {
  return templates.render("card", {
    data: { hasEyebrow: Boolean(eyebrow), hasDescription: Boolean(description), hasMetadata: Boolean(metadata) },
    slots: { eyebrow, title, description, metadata },
  });
}

function Pagination({
  label,
  previous,
  next,
}: {
  label: string;
  previous: ReactNode;
  next: ReactNode;
}) {
  return templates.render("pagination", { slots: { label, previous, next } });
}

function Auth({
  siteName,
  siteIconUrl,
  children,
}: {
  siteName: string;
  siteIconUrl?: string;
  children: ReactNode;
}) {
  return (
    <main className="relative grid min-h-screen overflow-hidden bg-[var(--site-background)] lg:grid-cols-[minmax(var(--site-navigation-width),0.9fr)_minmax(0,1.1fr)]">
      <section className="relative hidden place-items-center p-[var(--site-section-gap)] text-[var(--site-on-primary)] lg:grid overflow-hidden bg-[var(--site-primary)]">
        <div className="pointer-events-none absolute -inset-24 opacity-20" aria-hidden="true">
          <span className="absolute -start-16 -top-16 size-[28rem] rounded-full border border-[var(--site-on-primary)]" />
          <span className="absolute -bottom-40 -end-24 size-[34rem] rounded-full border border-[var(--site-on-primary)]" />
          <span className="absolute bottom-16 start-12 size-24 rounded-full border border-[var(--site-secondary)]" />
        </div>
        <div className="relative flex h-full w-full max-w-[var(--site-form-width)] flex-col justify-between">
          <div className="flex items-center gap-3">
            {siteIconUrl ? <img src={siteIconUrl} alt="" className="size-11 shrink-0 rounded-[var(--site-card-radius)] object-contain ring-1 ring-[var(--site-on-primary)]/20" /> : <span className="grid size-11 shrink-0 place-items-center rounded-[var(--site-card-radius)] bg-[var(--site-on-primary)] text-sm font-black text-[var(--site-primary)]">{initials(siteName)}</span>}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{siteName}</p>
              <p className="mt-0.5 text-xs uppercase tracking-[0.14em] text-[var(--site-on-primary)]/60">Member access</p>
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--site-secondary)]">Member access</p>
            <h1 className="mt-4 text-4xl font-black tracking-tight">
              Sign in to your community
            </h1>
            <p className="mt-5 max-w-md leading-7 text-[var(--site-on-primary)]/70">
              Use the phone number or email connected to your member account.
            </p>
            <ol className="mt-8 space-y-3 text-sm text-[var(--site-on-primary)]/85">
              <li className="flex items-center gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full border border-[var(--site-on-primary)]/30 text-[11px] font-bold text-[var(--site-secondary)]">01</span><span>Choose phone or email</span></li>
              <li className="flex items-center gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full border border-[var(--site-on-primary)]/30 text-[11px] font-bold text-[var(--site-secondary)]">02</span><span>Enter your account detail</span></li>
              <li className="flex items-center gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full border border-[var(--site-on-primary)]/30 text-[11px] font-bold text-[var(--site-secondary)]">03</span><span>Use your password or one-time code</span></li>
            </ol>
          </div>
          <div className="flex items-center gap-3 text-xs uppercase tracking-[0.14em] text-[var(--site-on-primary)]/60">
            <span className="h-px w-8 bg-[var(--site-secondary)]" aria-hidden="true" />
            <span>Secure Site access</span>
          </div>
        </div>
      </section>
      <section
        className="relative flex min-h-screen items-start justify-center bg-[var(--site-surface)] px-[var(--site-page-gutter)] py-[var(--site-section-gap)] lg:items-center"
        aria-label={`Sign in to ${siteName}`}
      >
        <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[var(--site-secondary)] lg:hidden" aria-hidden="true" />
        <div className="w-full max-w-[var(--site-form-width)]">
          <div className="site-card relative overflow-hidden p-[var(--site-card-padding)]">
            <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[var(--site-primary)]" aria-hidden="true" />
            <div className="mb-6 flex items-center gap-3 border-b border-[var(--site-border)] pb-5">
              {siteIconUrl ? <img src={siteIconUrl} alt="" className="size-11 shrink-0 rounded-[var(--site-card-radius)] object-contain ring-1 ring-[var(--site-border)]" /> : <span className="grid size-11 shrink-0 place-items-center rounded-[var(--site-card-radius)] bg-[var(--site-primary)] text-sm font-black text-[var(--site-on-primary)]">{initials(siteName)}</span>}
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--site-muted-text)]">
                  Member sign in
                </p>
                <p className="mt-0.5 truncate text-base font-semibold">
                  {siteName}
                </p>
              </div>
            </div>
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}

function Avatar({
  name,
  large = false,
  extraLarge = false,
}: {
  name: string;
  large?: boolean;
  extraLarge?: boolean;
}) {
  const size = extraLarge
    ? "size-14 border-4 border-[var(--site-surface)] text-sm"
    : large
      ? "size-11 text-xs"
      : "size-8 text-[10px]";
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full bg-[var(--site-background)] font-black text-[var(--site-text)] ${size}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function visibleNavigation(
  items: readonly ThemeNavigationItem[],
  surface: ThemeSurface,
): readonly ThemeNavigationItem[] {
  return items.filter((item) => item.surfaces.includes(surface));
}
function flattenNetworkItems(
  items: readonly ThemeNavigationItem[],
): readonly ThemeNavigationItem[] {
  return items
    .filter((item) => item.slot === "network")
    .flatMap((item) => (item.children?.length ? item.children : [item]));
}
function networkDestination(
  items: readonly ThemeNavigationItem[],
  activePath: string,
): ThemeNavigationItem | undefined {
  return flattenNetworkItems(items).find((item) =>
    pathIsActive(activePath, item.href),
  );
}
function pathIsActive(activePath: string, href: string): boolean {
  return href === "/"
    ? activePath === "/"
    : activePath === href || activePath.startsWith(`${href}/`);
}
function initials(value: string): string {
  return (
    value
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "AC"
  );
}

export const communitySiteTheme: SiteThemeDefinition = Object.freeze({
  key: communityThemeManifest.key,
  slotApiVersion: SITE_THEME_SLOT_API_VERSION,
  blockTheme: communityBlockTheme,
  formAdapter: publicFormAdapter,
  menuLocations,
  widgetAreas,
  Root,
  Header,
  Footer,
  Home,
  Page,
  Collection,
  Card,
  Pagination,
  Auth,
});
