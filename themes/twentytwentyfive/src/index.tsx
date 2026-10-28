import * as React from 'react';
import type { ComponentProps } from 'react';
import { parseThemeManifest } from '@platform/extensions';
import { DEFAULT_THEME_MENU_LOCATIONS, DEFAULT_THEME_WIDGET_AREAS } from '@platform/extensions/theme-layout';
import { createTemplateRegistry, publicFormAdapter } from '@platform/ui';
import { createBlockTheme, type Block, type BlockRendererProps } from '@platform/ui/block-theme';
import { SafeMarkdown } from '@platform/ui/safe-markdown';
import { isSafeThemeUrl } from '@platform/ui/theme-url';
import type {
  RegisteredSiteTheme,
  SiteThemeDefinition,
  ThemeLink,
  ThemeNavigationItem,
  ThemePostSummary,
  ThemeSite,
  ThemeSurface,
} from '@platform/ui/site-theme';
import manifestJSON from '../manifest.json' with { type: 'json' };

const manifest = parseThemeManifest(manifestJSON);
const blockTheme = createBlockTheme(manifest.key, (registrar) => {
  registrar.register_block_renderer('core.container', BlockContainer);
  registrar.register_block_renderer('core.section', BlockSection);
  registrar.register_block_renderer('core.columns', BlockColumns);
  registrar.register_block_renderer('core.heading', BlockHeading);
  registrar.register_block_renderer('core.text', BlockText);
  registrar.register_block_renderer('core.rich-text', BlockRichText);
  registrar.register_block_renderer('core.image', BlockImage);
  registrar.register_block_renderer('core.button', BlockButton);
  for (const type of ['query', 'post-card', 'form', 'input']) registrar.register_block_renderer(`core.${type}`, BlockPassthrough);
});

function BlockContainer({ children }: BlockRendererProps) {
  return <div className="mx-auto w-full max-w-[var(--site-wide-width)]">{children}</div>;
}

function BlockSection({ children }: BlockRendererProps) {
  return <section className="py-[var(--site-section-gap)]">{children}</section>;
}

function BlockColumns({ children, context }: BlockRendererProps) {
  return <div className={`grid gap-[var(--site-component-gap)] ${context.viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'}`}>{children}</div>;
}

function BlockHeading({ block, children, context }: BlockRendererProps) {
  const level = blockHeadingLevel(block);
  const value = blockText(block, 'text') || 'Heading';
  const props = { className: `font-semibold tracking-tight text-[var(--site-text)] ${context.viewport === 'mobile' ? 'text-2xl' : 'text-3xl'}` };
  if (level === 1) return <><h1 {...props}>{value}</h1>{children}</>;
  if (level === 3) return <><h3 {...props}>{value}</h3>{children}</>;
  if (level === 4) return <><h4 {...props}>{value}</h4>{children}</>;
  if (level === 5) return <><h5 {...props}>{value}</h5>{children}</>;
  if (level === 6) return <><h6 {...props}>{value}</h6>{children}</>;
  return <><h2 {...props}>{value}</h2>{children}</>;
}

function BlockText({ block, children }: BlockRendererProps) {
  return <><p className="whitespace-pre-wrap text-base leading-7 text-[var(--site-muted-text)]">{blockText(block, 'text')}</p>{children}</>;
}

function BlockRichText({ block, children, context }: BlockRendererProps) {
  return <div className="whitespace-pre-wrap text-base leading-7 text-[var(--site-muted-text)]"><SafeMarkdown source={blockText(block, 'markdown') || blockText(block, 'text')} siteHref={context.siteHref} />{children}</div>;
}

function BlockImage({ block, children }: BlockRendererProps) {
  const source = blockText(block, 'src') || blockText(block, 'url');
  const decorative = block.content.decorative === true;
  const alternative = blockText(block, 'alt').trim();
  if (!isSafeThemeUrl(source) || (!decorative && !alternative)) return <>{children}</>;
  return <><img className="h-auto w-full rounded-[var(--site-card-radius)]" src={source} alt={decorative ? '' : alternative} loading="lazy" />{children}</>;
}

function BlockButton({ block, children }: BlockRendererProps) {
  const href = blockText(block, 'href');
  if (!isSafeThemeUrl(href)) return <>{children}</>;
  return <><a className="inline-flex min-h-[var(--site-control-height)] items-center rounded-[var(--site-control-radius)] bg-[var(--site-primary)] px-[var(--site-button-padding)] py-2 text-sm font-semibold text-[var(--site-on-primary)] hover:bg-[var(--site-link)]" href={href}>{blockText(block, 'text') || 'Learn more'}</a>{children}</>;
}

function BlockPassthrough({ children }: BlockRendererProps) {
  return <>{children}</>;
}

function blockText(block: Block, key: string): string {
  const value = block.content[key];
  return typeof value === 'string' ? value : '';
}

function blockHeadingLevel(block: Block): 1 | 2 | 3 | 4 | 5 | 6 {
  const value = block.content.level;
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6 ? value as 1 | 2 | 3 | 4 | 5 | 6 : 2;
}

const frame = 'mx-auto min-w-0 w-full max-w-[var(--site-wide-width)] px-[var(--site-page-gutter)]';
const card = 'rounded-[var(--site-card-radius)] border border-[var(--site-border)] bg-[var(--site-surface)] shadow-[var(--site-card-shadow)]';
const control = 'min-h-[var(--site-control-height)] rounded-[var(--site-control-radius)]';
const templates = createTemplateRegistry({
  templates: {
    card: `<article class="rounded-[var(--site-card-radius)] min-w-0 [overflow-wrap:anywhere] border border-[var(--site-border)] bg-[var(--site-surface)] p-[var(--site-card-padding)] shadow-[var(--site-card-shadow)]">
      @if(hasEyebrow)<div class="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--site-link)]">@slot('eyebrow')</div>@endif
      <h2 class="mt-2 text-lg font-semibold">@slot('title')</h2>
      @if(hasDescription)<div class="mt-2 line-clamp-6 text-sm leading-6 text-[var(--site-muted-text)]">@slot('description')</div>@endif
      @if(hasMetadata)<div class="mt-4 border-t border-[var(--site-border)] pt-3 text-xs text-[var(--site-muted-text)]">@slot('metadata')</div>@endif
    </article>`,
    pagination: `<nav aria-label="Pagination" class="mt-4 flex flex-wrap items-center justify-end gap-3 border border-[var(--site-border)] bg-[var(--site-surface)] p-4 text-sm shadow-[var(--site-card-shadow)]">
      <span class="mr-auto text-[var(--site-muted-text)]">@slot('label')</span>@slot('previous')@slot('next')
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

const Root: SiteThemeDefinition['Root'] = ({ children, surface }) => (
  <div className="site-theme-twentytwentyfive flex min-h-screen flex-col bg-[var(--site-background)] text-[var(--site-text)]" data-site-surface={surface} data-site-theme={manifest.key}>
    {children}
  </div>
);

const Header: SiteThemeDefinition['Header'] = (props) => {
  const items = visibleNavigation(props.navigation, props.surface);
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--site-border)] bg-[var(--site-surface)]/95 backdrop-blur">
      <div className={`${frame} flex min-h-[var(--site-header-height)] items-center gap-[var(--site-component-gap)]`}>
        <Brand site={props.site} Link={props.Link} />
        <SiteSwitcher site={props.site} sites={props.sites} />
        <nav data-site-navigation="primary" aria-label={props.surface === 'member' ? 'Member navigation' : 'Site navigation'} className="ml-auto hidden min-w-0 items-stretch self-stretch md:flex">
          {props.renderNavigation?.(items) ?? items.map((item) => <NavigationLink key={item.key} item={item} activePath={props.activePath} Link={props.Link} />)}
        </nav>
        {props.search && <div className="hidden min-w-[var(--site-navigation-width)] max-w-[var(--site-search-width)] flex-1 lg:block">{props.search}</div>}
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
          {props.notification}
          {props.surface === 'public' && !props.userDisplayName ? (
            <props.Link href="/login" className={`${control} inline-flex items-center border border-[var(--site-border)] px-4 text-sm font-semibold hover:bg-[var(--site-background)]`}>Sign in</props.Link>
          ) : (
            <details className="relative">
              <summary className={`${control} flex cursor-pointer list-none items-center gap-2 px-2 text-sm font-semibold hover:bg-[var(--site-background)]`}>
                <Avatar name={props.userDisplayName ?? props.site.siteName} />
                <span className="hidden max-w-[var(--site-navigation-width)] truncate sm:block">{props.userDisplayName ?? 'Account'}</span>
              </summary>
              <div className={`absolute right-0 top-[calc(100%+0.5rem)] w-[var(--site-menu-width)] p-2 ${card}`}>
                <strong className="block truncate border-b border-[var(--site-border)] px-3 py-2 text-sm">{props.userDisplayName ?? props.site.siteName}</strong>
                <button className={`${control} mt-1 w-full px-3 text-left text-sm hover:bg-[var(--site-background)]`} disabled={props.logoutPending} onClick={props.onLogout} type="button">Sign out</button>
              </div>
            </details>
          )}
          <details className="relative md:hidden">
            <summary aria-label="Open navigation" className={`${control} grid min-w-[var(--site-control-height)] cursor-pointer list-none place-items-center border border-[var(--site-border)] text-lg`}>☰</summary>
            <nav data-site-navigation="primary" aria-label="Mobile navigation" className={`absolute right-0 top-[calc(100%+0.5rem)] w-[var(--site-menu-width)] p-2 ${card}`}>
              {props.renderNavigation?.(items) ?? items.map((item) => <MobileNavigationItem key={item.key} item={item} Link={props.Link} />)}
            </nav>
          </details>
        </div>
      </div>
      {props.areas?.['header.primary']}
      {props.areas?.['header.secondary']}
    </header>
  );
};

function Brand({ site, Link }: { site: ThemeSite; Link: ThemeLink }) {
  return (
    <Link href="/" className="flex min-w-0 max-w-[var(--site-navigation-width)] items-center gap-3">
      {site.iconUrl ? <img data-site-brand="logo" alt="" className="size-10 shrink-0 object-cover" src={site.iconUrl} /> : <span data-site-brand="logo" aria-hidden="true" className="grid size-10 shrink-0 place-items-center bg-[var(--site-primary)] text-xs font-bold text-[var(--site-on-primary)]">{initials(site.siteName)}</span>}
      <span data-site-brand="details" className="min-w-0"><strong className="block truncate text-base leading-5">{site.siteName}</strong><span className={`truncate text-xs text-[var(--site-muted-text)] ${site.tagline ? 'block' : 'hidden sm:block'}`}>{site.tagline || site.networkName}</span></span>
    </Link>
  );
}

function SiteSwitcher({ site, sites }: { site: ThemeSite; sites: readonly { id: string; name: string; networkName: string; href: string; active: boolean }[] }) {
  return <details className="relative shrink-0">
    <summary aria-label="Switch Site" className="flex min-h-[var(--site-control-height)] cursor-pointer list-none items-center gap-1 rounded-[var(--site-control-radius)] border border-[var(--site-border)] bg-[var(--site-background)] px-3 text-xs font-semibold hover:border-[var(--site-primary)]">
      <span className="sm:hidden">Sites</span><span className="hidden sm:inline">Switch Site</span><span aria-hidden="true">⌄</span>
    </summary>
    <div className={`absolute left-0 top-[calc(100%+0.5rem)] w-[var(--site-menu-width)] p-2 ${card}`}>
      <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--site-muted-text)]">{site.siteName}</p>
      {sites.map((option) => <a key={option.id} href={option.href} aria-current={option.active ? 'page' : undefined} className={`block rounded-[var(--site-control-radius)] px-3 py-2 ${option.active ? 'bg-[var(--site-background)] text-[var(--site-link)]' : 'hover:bg-[var(--site-background)]'}`}><strong className="block truncate text-sm">{option.name}</strong><span className="block truncate text-xs text-[var(--site-muted-text)]">{option.networkName}</span></a>)}
    </div>
  </details>;
}

function NavigationLink({ item, activePath, Link }: { item: ThemeNavigationItem; activePath: string; Link: ThemeLink }) {
  const active = pathIsActive(activePath, item.href) || item.children?.some((child) => pathIsActive(activePath, child.href));
  return <Link data-site-navigation={item.slot} href={item.href} aria-current={active ? 'page' : undefined} className={`inline-flex min-w-20 items-center justify-center border-b-2 px-3 text-sm font-semibold ${active ? 'border-[var(--site-primary)] text-[var(--site-link)]' : 'border-transparent text-[var(--site-muted-text)] hover:text-[var(--site-text)]'}`}>{item.label}</Link>;
}

function MobileNavigationItem({ item, Link }: { item: ThemeNavigationItem; Link: ThemeLink }) {
  if (!item.children?.length) return <Link data-site-navigation={item.slot} href={item.href} className={`${control} flex items-center px-3 text-sm font-semibold hover:bg-[var(--site-background)]`}>{item.label}</Link>;
  return (
    <details data-site-navigation={item.slot}>
      <summary className={`${control} flex cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold hover:bg-[var(--site-background)]`}>{item.label}<span aria-hidden="true">⌄</span></summary>
      <div className="ml-3 border-l border-[var(--site-border)] pl-2">{item.children.map((child) => <Link data-site-navigation={child.slot} key={child.key} href={child.href} className="block px-3 py-2 text-sm text-[var(--site-muted-text)] hover:text-[var(--site-link)]">{child.label}</Link>)}</div>
    </details>
  );
}

const Footer: SiteThemeDefinition['Footer'] = ({ site, surface, widgets, privacyLink, areas }) => {
  const columns = ['footer.column.1', 'footer.column.2', 'footer.column.3', 'footer.column.4'];
  const hasColumns = columns.some((area) => React.Children.toArray(areas?.[area]).length > 0);
  return (
  <footer className="mt-auto border-t border-[var(--site-border)] bg-[var(--site-surface)]">
    {widgets}
    {hasColumns && <div className={`${frame} grid grid-cols-1 gap-[var(--site-component-gap)] py-7 sm:grid-cols-2 lg:grid-cols-4`}>
      {columns.map((area) => <div key={area}>{areas?.[area]}</div>)}
    </div>}
    <div className={`${frame} flex flex-col gap-3 border-t border-[var(--site-border)] py-5 text-sm text-[var(--site-muted-text)] sm:flex-row sm:items-center sm:justify-between`}>
      <div><strong className="text-[var(--site-text)]">{site.siteName}</strong><span> · {site.networkName}</span></div>
      <div>{surface === 'member' ? 'Member area' : 'Public Site'}{privacyLink && <> · {privacyLink}</>}</div>
    </div>
  </footer>
  );
};

const Home: SiteThemeDefinition['Home'] = (props) => props.surface === 'member' ? <MemberHome {...props} /> : <PublicHome {...props} />;

function PublicHome({ publicContent, posts, postsState, Link }: ComponentProps<SiteThemeDefinition['Home']>) {
  return (
    <main className="flex-1">
      {publicContent.coverUrl && <img data-site-cover alt="" src={publicContent.coverUrl} className="aspect-[16/5] w-full object-cover" />}
      <section className={`${frame} grid gap-[var(--site-section-gap)] py-[var(--site-section-gap)] lg:grid-cols-[minmax(0,1.4fr)_minmax(var(--site-navigation-width),0.6fr)]`}>
        <div className="self-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--site-link)]">{publicContent.eyebrow}</p>
          <h1 className="mt-4 max-w-4xl text-4xl font-semibold leading-tight tracking-[-0.03em] sm:text-6xl">{publicContent.title}</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--site-muted-text)]">{publicContent.description}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href={publicContent.primaryAction.href} className={`${control} inline-flex items-center bg-[var(--site-primary)] px-5 text-sm font-semibold text-[var(--site-on-primary)]`}>{publicContent.primaryAction.label}</Link>
            <Link href={publicContent.secondaryAction.href} className={`${control} inline-flex items-center border border-[var(--site-border)] bg-[var(--site-surface)] px-5 text-sm font-semibold`}>{publicContent.secondaryAction.label}</Link>
          </div>
        </div>
        <aside className={`${card} self-start p-[var(--site-card-padding)]`}><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--site-link)]">{publicContent.featureEyebrow}</p><h2 className="mt-3 text-2xl font-semibold">{publicContent.featureTitle}</h2><p className="mt-4 text-sm leading-6 text-[var(--site-muted-text)]">{publicContent.featureDescription}</p></aside>
      </section>
      <section className={`${frame} pb-[var(--site-section-gap)]`}>
        <header className="mb-5 flex items-end justify-between gap-4 border-b border-[var(--site-border)] pb-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--site-link)]">{publicContent.updatesEyebrow}</p><h2 className="mt-1 text-2xl font-semibold">{publicContent.updatesTitle}</h2></div><Link href={publicContent.updatesAction.href} className="text-sm font-semibold text-[var(--site-link)] hover:underline">{publicContent.updatesAction.label}</Link></header>
        {postsState}
        {posts.length > 0 && <Collection>{posts.map((post) => <PostCard key={post.id} post={post} />)}</Collection>}
      </section>
    </main>
  );
}

function MemberHome({ site, publicContent, viewerDisplayName, navigation, posts, postsState, rightRail, Link, areas }: ComponentProps<SiteThemeDefinition['Home']>) {
  const items = visibleNavigation(navigation, 'member');
  return (
    <main className={`${frame} grid grid-cols-1 flex-1 items-start gap-[var(--site-component-gap)] py-[var(--site-section-gap)] lg:grid-cols-[var(--site-navigation-width)_minmax(0,1fr)_var(--site-navigation-width)]`}>
      {publicContent.coverUrl && <img data-site-cover src={publicContent.coverUrl} alt="" className="col-span-full aspect-[16/5] w-full object-cover" />}
      <aside className="hidden lg:sticky lg:top-[calc(var(--site-header-height)+1rem)] lg:block"><div className={`${card} p-4`}><Avatar name={viewerDisplayName ?? site.siteName} large /><strong className="mt-3 block truncate">{viewerDisplayName ?? 'Member'}</strong><span className="text-sm text-[var(--site-muted-text)]">{site.siteName}</span></div><nav aria-label="Member shortcuts" className={`${card} mt-3 p-2`}>{items.map((item) => <MobileNavigationItem key={item.key} item={item} Link={Link} />)}</nav>{areas?.['sidebar.primary']}</aside>
      <section className="min-w-0 [overflow-wrap:anywhere]" aria-label="Home feed"><header className={`${card} mb-3 p-4`}><h1 className="text-xl font-semibold">Home</h1><p className="mt-1 text-sm text-[var(--site-muted-text)]">Updates from {site.siteName}</p></header>{postsState}<div className="grid grid-cols-1 gap-3">{posts.map((post) => <PostCard key={post.id} post={post} />)}</div></section>
      <aside className="hidden lg:sticky lg:top-[calc(var(--site-header-height)+1rem)] lg:block" aria-label="Important information">{rightRail}</aside>
    </main>
  );
}

function PostCard({ post }: { post: ThemePostSummary }) {
  return <Card eyebrow={post.type} title={post.title} description={post.body} metadata={post.publishedLabel || post.status} />;
}

const Page: SiteThemeDefinition['Page'] = ({ title, description, action, children }) => <main className={`${frame} min-w-0 flex-1 [overflow-wrap:anywhere] py-[var(--site-section-gap)]`}><header className="mb-[var(--site-component-gap)] flex flex-wrap items-end justify-between gap-4 border-b border-[var(--site-border)] pb-5"><div><h1 className="text-3xl font-semibold tracking-tight">{title}</h1>{description && <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--site-muted-text)]">{description}</p>}</div>{action}</header>{children}</main>;

const Collection: SiteThemeDefinition['Collection'] = ({ children }) => <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>;

const Card: SiteThemeDefinition['Card'] = ({ eyebrow, title, description, metadata }) => templates.render('card', {
  data: { hasEyebrow: Boolean(eyebrow), hasDescription: Boolean(description), hasMetadata: Boolean(metadata) },
  slots: { eyebrow, title, description, metadata },
});

const Pagination: SiteThemeDefinition['Pagination'] = ({ label, previous, next }) => templates.render('pagination', { slots: { label, previous, next } });

const Auth: SiteThemeDefinition['Auth'] = ({ siteName, siteIconUrl, children }) => (
  <main className="relative grid min-h-screen overflow-hidden bg-[var(--site-background)] lg:grid-cols-[minmax(var(--site-navigation-width),0.8fr)_minmax(0,1.2fr)]">
    <section className="relative hidden overflow-hidden bg-[var(--site-primary)] p-[var(--site-section-gap)] text-[var(--site-on-primary)] lg:flex lg:flex-col lg:justify-between">
      <div className="pointer-events-none absolute -inset-24 opacity-20" aria-hidden="true"><span className="absolute -start-16 -top-16 size-[28rem] rounded-full border border-[var(--site-on-primary)]" /><span className="absolute -bottom-40 -end-24 size-[34rem] rounded-full border border-[var(--site-on-primary)]" /></div>
      <div className="relative flex items-center gap-3">{siteIconUrl ? <img alt="" src={siteIconUrl} className="size-12 rounded-[var(--site-card-radius)] object-cover ring-1 ring-[var(--site-on-primary)]/20" /> : <span className="grid size-12 place-items-center rounded-[var(--site-card-radius)] bg-[var(--site-on-primary)] text-sm font-semibold text-[var(--site-primary)]">{initials(siteName)}</span>}<div><strong className="block text-lg">{siteName}</strong><span className="text-xs uppercase tracking-[0.14em] text-[var(--site-on-primary)]/60">Member access</span></div></div>
      <div className="relative"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--site-secondary)]">Member access</p><h1 className="mt-4 max-w-md text-4xl font-semibold leading-tight">Welcome back</h1><p className="mt-4 max-w-md leading-7 text-[var(--site-on-primary)]/80">Sign in with the account connected to this Site.</p><div className="mt-8 h-px w-12 bg-[var(--site-secondary)]" aria-hidden="true" /></div>
      <span className="relative text-xs uppercase tracking-[0.14em] text-[var(--site-on-primary)]/60">Secure Site access</span>
    </section>
    <section className="relative flex min-h-screen items-start justify-center bg-[var(--site-surface)] px-[var(--site-page-gutter)] py-[var(--site-section-gap)] lg:items-center" aria-label={`Sign in to ${siteName}`}>
      <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[var(--site-secondary)] lg:hidden" aria-hidden="true" />
      <div className="w-full max-w-[var(--site-form-width)]"><div className="site-card relative overflow-hidden p-[var(--site-card-padding)]"><span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[var(--site-primary)]" aria-hidden="true" />{children}</div></div>
    </section>
  </main>
);

function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-[var(--site-primary)] font-semibold text-[var(--site-on-primary)] ${large ? 'size-12 text-sm' : 'size-8 text-xs'}`}>{initials(name)}</span>;
}

function visibleNavigation(items: readonly ThemeNavigationItem[], surface: ThemeSurface) {
  return items.filter((item) => item.surfaces.includes(surface));
}

function pathIsActive(activePath: string, href: string) {
  return href === '/' ? activePath === '/' : activePath === href || activePath.startsWith(`${href}/`);
}

function initials(value: string) {
  return value.split(/\s+/u).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'S';
}

export const defaultSiteTheme: SiteThemeDefinition = Object.freeze({
  key: manifest.key,
  slotApiVersion: manifest.slotApiVersion,
  blockTheme,
  formAdapter: publicFormAdapter,
  menuLocations: DEFAULT_THEME_MENU_LOCATIONS,
  widgetAreas: DEFAULT_THEME_WIDGET_AREAS,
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

export const twentytwentyfiveTheme: RegisteredSiteTheme<typeof manifest> = Object.freeze({ manifest, theme: defaultSiteTheme });
export default twentytwentyfiveTheme;
