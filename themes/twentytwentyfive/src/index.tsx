import type { ComponentProps } from 'react';
import { parseThemeManifest } from '@platform/extensions';
import { publicFormAdapter } from '@platform/ui';
import { createBlockTheme, type BlockRendererProps } from '@platform/ui/block-theme';
import type { RegisteredSiteTheme, SiteThemeDefinition } from '@platform/ui/site-theme';
import manifestJSON from '../manifest.json' with { type: 'json' };

const manifest = parseThemeManifest(manifestJSON);
const Passthrough = ({ children }: BlockRendererProps) => <>{children}</>;
const blockTheme = createBlockTheme(manifest.key, (registrar) => {
  for (const type of ['container', 'section', 'columns', 'heading', 'text', 'rich-text', 'image', 'button', 'query', 'post-card', 'form', 'input']) {
    registrar.register_block_renderer(`core.${type}`, Passthrough);
  }
});
const LinkList = ({ navigation, Link }: Pick<ComponentProps<SiteThemeDefinition['Header']>, 'navigation' | 'Link'>) => <nav>{navigation.map((item) => <Link key={item.key} href={item.href}>{item.label}</Link>)}</nav>;
const Root: SiteThemeDefinition['Root'] = ({ children }) => <div data-site-theme={manifest.key}>{children}</div>;
const Header: SiteThemeDefinition['Header'] = ({ site, navigation, Link }) => <header><strong>{site.siteName}</strong><LinkList navigation={navigation} Link={Link} /></header>;
const Footer: SiteThemeDefinition['Footer'] = ({ site, widgets, privacyLink }) => <footer>{widgets}{site.siteName}{privacyLink}</footer>;
const Home: SiteThemeDefinition['Home'] = ({ publicContent, posts, postsState, rightRail, Link }) => <main>{publicContent.coverUrl && <img data-site-cover src={publicContent.coverUrl} alt="" />}<h1>{publicContent.title}</h1><p>{publicContent.description}</p><Link href={publicContent.primaryAction.href}>{publicContent.primaryAction.label}</Link>{postsState}{posts.map((post) => <article key={post.id}><h2>{post.title}</h2><p>{post.body}</p></article>)}{rightRail}</main>;
const Page: SiteThemeDefinition['Page'] = ({ title, description, action, children }) => <main><h1>{title}</h1>{description && <p>{description}</p>}{action}{children}</main>;
const Collection: SiteThemeDefinition['Collection'] = ({ children }) => <div>{children}</div>;
const Card: SiteThemeDefinition['Card'] = ({ eyebrow, title, description, metadata }) => <article>{eyebrow && <small>{eyebrow}</small>}<h2>{title}</h2>{description && <p>{description}</p>}{metadata && <small>{metadata}</small>}</article>;
const Pagination: SiteThemeDefinition['Pagination'] = ({ label, previous, next }) => <nav aria-label="Pagination"><span>{label}</span>{previous}{next}</nav>;
const Auth: SiteThemeDefinition['Auth'] = ({ siteName, children }) => <main><h1>{siteName}</h1>{children}</main>;

export const defaultSiteTheme: SiteThemeDefinition = Object.freeze({ key: manifest.key, slotApiVersion: manifest.slotApiVersion, blockTheme, formAdapter: publicFormAdapter, menuLocations: [{ id: 'primary', label: 'Primary navigation' }], widgetAreas: [{ id: 'member.right', label: 'Member right rail' }, { id: 'public.footer', label: 'Public footer' }], Root, Header, Footer, Home, Page, Collection, Card, Pagination, Auth });
export const twentytwentyfiveTheme: RegisteredSiteTheme<typeof manifest> = Object.freeze({ manifest, theme: defaultSiteTheme });
export default twentytwentyfiveTheme;
