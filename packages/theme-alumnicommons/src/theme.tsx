import type { ReactNode } from "react";
import {
  ChevronDown,
  Home as HomeIcon,
  Menu,
  Network as NetworkIcon,
} from "lucide-react";
import { publicFormAdapter } from "@alumnicommons/ui";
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
} from "@alumnicommons/ui/site-theme";
import { alumniCommonsThemeManifest } from "./manifest.ts";
import { alumniCommonsBlockTheme } from "./block-theme.tsx";

const menuLocations = Object.freeze([
  { id: "primary", label: "Primary navigation" },
  { id: "network", label: "Network navigation" },
  { id: "utility", label: "Utility navigation" },
  { id: "special", label: "Highlighted member action" },
]);
const widgetAreas = Object.freeze([
  { id: "member.right", label: "Member right rail" },
  { id: "public.footer", label: "Public footer" },
]);

function Root({
  children,
  surface,
}: {
  children: ReactNode;
  surface: ThemeSurface;
}) {
  return (
    <div
      className={`site-theme-alumnicommons flex min-h-screen flex-col text-slate-950 ${surface === "member" ? "bg-[#f3f5f7]" : "bg-[#fffdf9]"}`}
      data-site-surface={surface}
      data-site-theme={alumniCommonsThemeManifest.key}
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
  userDisplayName?: string;
  notification?: ReactNode;
  search?: ReactNode;
  logoutPending: boolean;
  onLogout: () => void;
  Link: ThemeLink;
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
  userDisplayName,
  Link,
}: Parameters<typeof Header>[0]) {
  const items = visibleNavigation(navigation, "public").filter(
    (item) => item.slot === "primary",
  );
  return (
    <header className="sticky top-0 z-40 border-b border-[#e4ded1] bg-[#fffdf9]/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-[1180px] items-center gap-4 px-4 sm:px-6">
        <Brand Link={Link} site={site} tone="public" />
        <nav
          aria-label="Site navigation"
          className="ml-auto hidden items-stretch self-stretch md:flex"
        >
          {items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={
                pathIsActive(activePath, item.href) ? "page" : undefined
              }
              className={`inline-flex min-w-20 items-center justify-center border-b-2 px-3 text-sm font-semibold transition-colors ${pathIsActive(activePath, item.href) ? "border-[#ef7b22] text-[#102e4a]" : "border-transparent text-slate-600 hover:text-[#102e4a]"}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {userDisplayName ? (
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#d9d1c3] bg-white px-3 text-sm font-semibold text-[#102e4a]"
            >
              <Avatar name={userDisplayName} />
              <span className="hidden sm:inline">Member area</span>
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-10 items-center px-2 text-sm font-semibold text-[#102e4a]"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="hidden min-h-10 items-center rounded-full bg-[#ef7b22] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#d96815] sm:inline-flex"
              >
                Join the community
              </Link>
            </>
          )}
          <details className="relative md:hidden">
            <summary
              className="grid size-10 cursor-pointer list-none place-items-center rounded-full border border-[#d9d1c3] text-[#102e4a]"
              aria-label="Open site menu"
            >
              <Menu className="size-5" aria-hidden="true" />
            </summary>
            <nav
              className="absolute right-0 top-12 w-56 rounded-xl border border-[#ded7ca] bg-white p-2 shadow-xl"
              aria-label="Mobile site navigation"
            >
              {items.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-[#f6f1e8]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

function MemberHeader({
  site,
  sites,
  activePath,
  navigation,
  userDisplayName,
  notification,
  search,
  logoutPending,
  onLogout,
  Link,
}: Parameters<typeof Header>[0]) {
  const items = visibleNavigation(navigation, "member");
  const primaryItems = items.filter(
    (item) => item.slot === "primary" || item.slot === "network",
  );
  const specialItems = items.filter((item) => item.slot === "special");
  const activeNetwork = networkDestination(items, activePath);
  return (
    <header className="sticky top-0 z-40 text-white shadow-sm">
      <div className="bg-[#102e4a]">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-2 px-3 sm:px-5">
          <Brand Link={Link} site={site} tone="member" compact />
          <SiteSwitcher site={site} sites={sites} />
          <div className="hidden min-w-40 max-w-sm flex-1 md:flex">
            {search}
          </div>
          <div className="min-w-0 flex-1 md:hidden" />
          <nav
            aria-label="Member navigation"
            className="ml-auto hidden h-full items-stretch sm:flex"
          >
            {primaryItems.map((item) => (
              <MemberNavLink
                key={item.key}
                activePath={activePath}
                item={item}
                Link={Link}
              />
            ))}
          </nav>
          <div className="flex items-center gap-1 border-l border-white/15 pl-2">
            {notification && (
              <div className="grid size-9 place-items-center">
                {notification}
              </div>
            )}
            <details className="group relative">
              <summary
                className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 hover:bg-white/10"
                aria-label="Open account menu"
              >
                <Avatar name={userDisplayName ?? site.siteName} />
                <ChevronDown
                  className="size-3.5 text-white/70"
                  aria-hidden="true"
                />
              </summary>
              <div className="absolute right-0 top-12 w-64 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
                <div className="flex items-center gap-3 border-b border-slate-100 p-2.5">
                  <Avatar name={userDisplayName ?? site.siteName} large />
                  <div className="min-w-0">
                    <strong className="block truncate text-sm">
                      {userDisplayName ?? "Member"}
                    </strong>
                    <span className="text-xs text-slate-500">
                      View your account
                    </span>
                  </div>
                </div>
                <button
                  className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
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
                className="hidden min-h-9 items-center rounded-md bg-[#ef7b22] px-3 text-xs font-bold text-white hover:bg-[#d96815] lg:inline-flex"
              >
                {item.label}
              </Link>
            ))}
            <details className="relative sm:hidden">
              <summary
                className="grid size-10 cursor-pointer list-none place-items-center rounded-md hover:bg-white/10"
                aria-label="Open member menu"
              >
                <Menu className="size-5" aria-hidden="true" />
              </summary>
              <nav
                className="absolute right-0 top-12 w-64 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl"
                aria-label="Mobile member navigation"
              >
                {primaryItems.map((item) => (
                  <NestedMobileItem key={item.key} item={item} Link={Link} />
                ))}
              </nav>
            </details>
          </div>
        </div>
      </div>
      {activeNetwork && (
        <div className="border-b border-slate-200 bg-white text-slate-800">
          <div className="mx-auto flex h-11 max-w-[1180px] items-center gap-3 px-3 sm:px-5">
            <details className="relative">
              <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-md px-2 text-sm font-bold text-[#102e4a] hover:bg-slate-100">
                {activeNetwork.label}
                <ChevronDown className="size-4" aria-hidden="true" />
              </summary>
              <div className="absolute left-0 top-10 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {flattenNetworkItems(items).map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={
                      pathIsActive(activePath, item.href) ? "page" : undefined
                    }
                    className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </details>
            <span className="truncate text-xs text-slate-500">
              {activeNetwork.href === "/directory"
                ? "People in this Network"
                : `Browse ${activeNetwork.label.toLowerCase()}`}
            </span>
            <div className="ml-auto flex min-w-0 max-w-xs flex-1 md:hidden">
              {search}
            </div>
          </div>
        </div>
      )}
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
      className={`flex min-w-0 items-center gap-2.5 ${compact ? "max-w-44" : "max-w-[19rem]"}`}
    >
      <span
        className={`grid shrink-0 place-items-center overflow-hidden rounded-lg font-black ${compact ? "size-9 text-[11px]" : "size-10 text-xs"} ${tone === "member" ? "bg-white text-[#102e4a]" : "bg-[#102e4a] text-white"}`}
      >
        {site.iconUrl ? (
          <img alt="" className="size-full object-cover" src={site.iconUrl} />
        ) : (
          initials(site.siteName)
        )}
      </span>
      <span className={`min-w-0 ${compact ? "hidden xl:block" : "block"}`}>
        <strong className="block truncate text-sm leading-4">
          {site.siteName}
        </strong>
        {!compact && (
          <span
            className={`mt-0.5 block truncate text-[10px] font-semibold uppercase tracking-[0.16em] ${tone === "member" ? "text-white/60" : "text-[#ef7b22]"}`}
          >
            {site.networkName}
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
      <summary className="flex min-h-9 max-w-44 cursor-pointer list-none items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 text-xs font-semibold hover:bg-white/10">
        <span className="truncate">{site.siteName}</span>
        <ChevronDown
          className="size-3.5 shrink-0 text-white/70"
          aria-hidden="true"
        />
      </summary>
      <div className="absolute left-0 top-11 w-72 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
        <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
          Switch Site
        </p>
        {sites.map((option) => (
          <a
            key={option.id}
            href={option.href}
            aria-current={option.active ? "page" : undefined}
            className={`block rounded-lg px-3 py-2 ${option.active ? "bg-blue-50 text-[#0a66c2]" : "hover:bg-slate-50"}`}
          >
            <strong className="block truncate text-sm">{option.name}</strong>
            <span className="block truncate text-xs text-slate-500">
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
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-w-20 flex-col items-center justify-center border-b-2 px-2 text-[11px] font-semibold ${active ? "border-white text-white" : "border-transparent text-white/70 hover:text-white"}`}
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
        href={item.href}
        className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"
      >
        {item.label}
      </Link>
    );
  return (
    <details>
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">
        {item.label}
        <ChevronDown className="size-4" />
      </summary>
      <div className="ml-2 border-l border-slate-200 pl-2">
        {item.children.map((child) => (
          <Link
            key={child.key}
            href={child.href}
            className="block rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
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
}: {
  site: ThemeSite;
  surface: ThemeSurface;
  widgets?: ReactNode;
}) {
  if (surface === "member")
    return (
      <footer className="mt-auto border-t border-slate-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
        {widgets}
        {site.siteName} · Powered by AlumniCommons
      </footer>
    );
  return (
    <footer className="mt-auto bg-[#102e4a] px-4 py-10 text-center text-sm text-white/70">
      {widgets}
      <strong className="block text-white">{site.siteName}</strong>
      <span className="mt-1 block">Connected through {site.networkName}</span>
    </footer>
  );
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
      <section className="border-b border-[#e5ddcf] bg-[#f6f0e5]">
        <div className="mx-auto grid max-w-[1180px] gap-7 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)] lg:py-16">
          <div className="self-center">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#ef7b22]">
              {publicContent.eyebrow}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-[-0.035em] text-[#102e4a] sm:text-5xl">
              {publicContent.title}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-650">
              {publicContent.description}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href={publicContent.primaryAction.href}
                className="inline-flex min-h-11 items-center rounded-full bg-[#ef7b22] px-5 text-sm font-bold text-white hover:bg-[#d96815]"
              >
                {publicContent.primaryAction.label}
              </Link>
              <Link
                href={publicContent.secondaryAction.href}
                className="inline-flex min-h-11 items-center rounded-full border border-[#102e4a]/25 bg-white px-5 text-sm font-bold text-[#102e4a] hover:bg-white/70"
              >
                {publicContent.secondaryAction.label}
              </Link>
            </div>
          </div>
          <div className="rounded-2xl bg-[#102e4a] p-6 text-white shadow-[0_18px_45px_rgba(16,46,74,0.18)]">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f5a25f]">
              {publicContent.featureEyebrow}
            </p>
            <h2 className="mt-3 text-2xl font-bold">
              {publicContent.featureTitle}
            </h2>
            <p className="mt-8 border-t border-white/15 pt-4 text-sm leading-6 text-white/70">
              {publicContent.featureDescription}
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#ef7b22]">
              {publicContent.updatesEyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-black text-[#102e4a]">
              {publicContent.updatesTitle}
            </h2>
          </div>
          <Link
            href={publicContent.updatesAction.href}
            className="text-sm font-bold text-[#0a66c2] hover:underline"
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
  viewerDisplayName,
  navigation,
  posts,
  postsState,
  Link,
  rightRail,
}: Parameters<typeof Home>[0]) {
  const items = visibleNavigation(navigation, "member");
  return (
    <main className="mx-auto grid w-full max-w-[1180px] flex-1 items-start gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[220px_minmax(0,1fr)_250px]">
      <aside
        className="hidden space-y-3 lg:sticky lg:top-[4.5rem] lg:block"
        aria-label="Member shortcuts"
      >
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="h-14 bg-gradient-to-r from-[#102e4a] to-[#1f6687]" />
          <div className="px-4 pb-4 text-center">
            <div className="-mt-7 flex justify-center">
              <Avatar name={viewerDisplayName ?? site.siteName} extraLarge />
            </div>
            <strong className="mt-2 block text-sm">
              {viewerDisplayName ?? "Member"}
            </strong>
            <span className="mt-1 block text-xs text-slate-500">
              {site.siteName}
            </span>
          </div>
        </section>
        <nav
          className="rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
          aria-label="Member menu"
        >
          {items.map((item) =>
            item.children?.length ? (
              <details key={item.key}>
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">
                  <span className="flex items-center gap-2">
                    <NetworkIcon className="size-4 text-slate-500" />
                    {item.label}
                  </span>
                  <ChevronDown className="size-4 text-slate-400" />
                </summary>
                <div className="ml-5 border-l border-slate-200 pl-2">
                  {item.children.map((child) => (
                    <Link
                      key={child.key}
                      href={child.href}
                      className="block rounded-md px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-[#0a66c2]"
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
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"
              >
                <HomeIcon className="size-4 text-slate-500" />
                {item.label}
              </Link>
            ),
          )}
        </nav>
      </aside>
      <section className="min-w-0" aria-label="Home feed">
        <details className="mb-3 rounded-xl border border-slate-200 bg-white shadow-xs lg:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 text-sm font-bold">
            <Avatar name={viewerDisplayName ?? site.siteName} />
            <span className="min-w-0 flex-1 truncate">
              {viewerDisplayName ?? "Member"}
            </span>
            <ChevronDown className="size-4 text-slate-500" aria-hidden="true" />
          </summary>
          <nav className="border-t border-slate-100 p-2" aria-label="Member menu">
            {items.map((item) => (
              <NestedMobileItem key={item.key} item={item} Link={Link} />
            ))}
          </nav>
        </details>
        <div className="mb-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-3">
            <Avatar name={viewerDisplayName ?? site.siteName} />
            <div>
              <h1 className="text-sm font-bold">Home</h1>
              <p className="text-xs text-slate-500">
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
              className="rounded-xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex items-start gap-3 px-4 pt-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#102e4a] text-xs font-black text-white">
                  {initials(site.siteName)}
                </span>
                <div className="min-w-0">
                  <strong className="block truncate text-sm">
                    {site.siteName}
                  </strong>
                  <span className="block text-xs text-slate-500">
                    {post.publishedLabel || post.status}
                  </span>
                </div>
              </div>
              <div className="px-4 py-3">
                <h2 className="text-base font-bold text-slate-950">
                  {post.title}
                </h2>
                <p className="mt-2 line-clamp-5 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {post.body}
                </p>
              </div>
              <div className="border-t border-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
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
    <main className="mx-auto w-full max-w-[1180px] flex-1 px-3 py-5 sm:px-5">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#102e4a]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-sm text-slate-600">{description}</p>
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
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>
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
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      {eyebrow && (
        <div className="text-[11px] font-bold uppercase tracking-[0.13em] text-[#0a66c2]">
          {eyebrow}
        </div>
      )}
      <h2 className="mt-2 text-base font-bold text-slate-950">{title}</h2>
      {description && (
        <div className="mt-2 line-clamp-5 text-sm leading-6 text-slate-600">
          {description}
        </div>
      )}
      {metadata && (
        <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {metadata}
        </div>
      )}
    </article>
  );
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
  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600"
    >
      <span className="mr-auto">{label}</span>
      {previous}
      {next}
    </nav>
  );
}

function Auth({
  siteName,
  children,
}: {
  siteName: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-screen bg-[#102e4a] lg:grid-cols-[minmax(0,0.9fr)_minmax(30rem,1.1fr)]">
      <section className="hidden place-items-center p-12 text-white lg:grid">
        <div className="max-w-md">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#f5a25f]">
            AlumniCommons
          </p>
          <h1 className="mt-4 text-4xl font-black tracking-tight">
            Welcome back to your alumni community.
          </h1>
          <p className="mt-5 leading-7 text-white/70">
            Connect with people and updates from {siteName}.
          </p>
        </div>
      </section>
      <section
        className="flex min-h-screen items-start justify-center bg-white px-4 py-8 sm:px-10 lg:items-center"
        aria-label={`Sign in to ${siteName}`}
      >
        <div className="w-full max-w-[450px]">
          <div className="mb-6 flex items-center gap-3 border-b border-slate-200 pb-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#102e4a] text-sm font-black text-white">
              {initials(siteName)}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                Member sign in
              </p>
              <p className="mt-0.5 truncate text-base font-semibold">
                {siteName}
              </p>
            </div>
          </div>
          {children}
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
    ? "size-14 border-4 border-white text-sm"
    : large
      ? "size-11 text-xs"
      : "size-8 text-[10px]";
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full bg-[#dce8f2] font-black text-[#102e4a] ${size}`}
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

export const alumniCommonsSiteTheme: SiteThemeDefinition = Object.freeze({
  key: alumniCommonsThemeManifest.key,
  slotApiVersion: SITE_THEME_SLOT_API_VERSION,
  blockTheme: alumniCommonsBlockTheme,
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
