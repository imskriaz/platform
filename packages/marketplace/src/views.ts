import type { MarketplacePackage, MarketplacePage } from './types.ts';

const marketplaceStyles = `
:root{color-scheme:light;--ink:#14221f;--muted:#61716d;--soft:#eef7f4;--line:#dbe5e1;--surface:#fff;--canvas:#f5f8f7;--brand:#087f6f;--brand-deep:#056456;--accent:#d6f1e9;--shadow:0 14px 40px rgba(28,63,55,.08);--radius:18px}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--canvas);color:var(--ink);font:15px/1.55 Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}a{color:inherit}button,input{font:inherit}.shell{width:min(1180px,calc(100% - 40px));margin-inline:auto}.topbar{height:70px;background:rgba(255,255,255,.92);border-bottom:1px solid rgba(219,229,225,.9);backdrop-filter:blur(14px);display:flex;align-items:center}.topbar .shell{display:flex;align-items:center;justify-content:space-between}.brand{display:inline-flex;align-items:center;gap:11px;color:var(--ink);font-weight:760;letter-spacing:-.02em;text-decoration:none}.brand-mark{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:linear-gradient(145deg,#079683,#05685c);box-shadow:0 8px 18px rgba(8,127,111,.22);color:#fff;font-size:14px;letter-spacing:-.04em}.top-link{color:var(--muted);font-size:14px;font-weight:650;text-decoration:none}.top-link:hover{color:var(--brand)}.hero{position:relative;overflow:hidden;border-bottom:1px solid var(--line);background:radial-gradient(circle at 78% 20%,rgba(55,184,158,.18),transparent 28%),linear-gradient(180deg,#fff 0%,#f2faf7 100%)}.hero:after{content:"";position:absolute;right:-80px;bottom:-150px;width:390px;height:390px;border:1px solid rgba(8,127,111,.13);border-radius:50%;box-shadow:0 0 0 58px rgba(8,127,111,.035),0 0 0 116px rgba(8,127,111,.025)}.hero .shell{position:relative;z-index:1;padding-block:68px 62px}.eyebrow{display:inline-flex;align-items:center;gap:8px;margin:0 0 14px;color:var(--brand-deep);font-size:13px;font-weight:750;letter-spacing:.04em;text-transform:uppercase}.eyebrow-dot{width:7px;height:7px;border-radius:99px;background:#18a88e;box-shadow:0 0 0 4px rgba(24,168,142,.13)}h1{max-width:680px;margin:0;font-size:clamp(35px,5vw,57px);line-height:1.06;letter-spacing:-.045em}.hero-copy{max-width:610px;margin:18px 0 28px;color:var(--muted);font-size:18px;line-height:1.6}.search{display:flex;width:min(660px,100%);padding:6px;background:#fff;border:1px solid #cfdcd7;border-radius:15px;box-shadow:0 15px 36px rgba(31,74,64,.11)}.search:focus-within{border-color:var(--brand);box-shadow:0 0 0 4px rgba(8,127,111,.12),0 15px 36px rgba(31,74,64,.11)}.search-icon{display:grid;place-items:center;width:44px;color:#72827e}.search input{min-width:0;flex:1;border:0;outline:0;background:transparent;color:var(--ink);font-size:16px}.search input::placeholder{color:#84928f}.search button,.primary-button{min-height:44px;border:0;border-radius:10px;background:var(--brand);color:#fff;font-weight:720;cursor:pointer}.search button{padding-inline:22px}.search button:hover,.primary-button:hover{background:var(--brand-deep)}.directory{padding-block:34px 70px}.directory-head{display:flex;align-items:end;justify-content:space-between;gap:24px;margin-bottom:18px}.directory-head h2{margin:0 0 4px;font-size:23px;letter-spacing:-.025em}.result-meta{margin:0;color:var(--muted);font-size:14px}.filters{display:flex;gap:7px;padding:4px;background:#e9efed;border-radius:12px}.filter{min-height:38px;padding:8px 14px;border-radius:9px;color:#54635f;font-size:14px;font-weight:680;text-decoration:none}.filter:hover{color:var(--ink)}.filter[aria-current="page"]{background:#fff;color:var(--brand-deep);box-shadow:0 1px 4px rgba(20,34,31,.1)}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.card{display:flex;min-height:238px;flex-direction:column;padding:21px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:0 1px 1px rgba(20,34,31,.02);transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease}.card:hover{transform:translateY(-2px);border-color:#bad4cc;box-shadow:var(--shadow)}.card-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:20px}.package-icon{display:grid;place-items:center;width:45px;height:45px;border-radius:13px;background:var(--soft);border:1px solid #d5e9e2;color:var(--brand-deep);font-size:18px;font-weight:800}.type-badge,.version-badge{display:inline-flex;align-items:center;min-height:26px;padding:4px 9px;border-radius:999px;background:#eff3f2;color:#586763;font-size:12px;font-weight:720;text-transform:capitalize}.card h3{margin:0 0 8px;font-size:19px;line-height:1.3;letter-spacing:-.025em}.card h3 a{text-decoration:none}.card h3 a:after{content:"";position:absolute;inset:0}.card{position:relative}.card-summary{display:-webkit-box;overflow:hidden;margin:0;color:var(--muted);-webkit-line-clamp:3;-webkit-box-orient:vertical}.card-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:auto;padding-top:22px;color:#6a7975;font-size:13px}.card-footer strong{overflow:hidden;color:#42504d;font-weight:650;text-overflow:ellipsis;white-space:nowrap}.empty{padding:58px 24px;text-align:center;background:#fff;border:1px dashed #c8d8d3;border-radius:var(--radius)}.empty-icon{display:grid;place-items:center;width:52px;height:52px;margin:0 auto 16px;border-radius:15px;background:var(--soft);color:var(--brand);font-size:24px}.empty h3{margin:0 0 6px;font-size:20px}.empty p{margin:0;color:var(--muted)}.pagination{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:28px}.page-link{display:inline-flex;min-height:42px;align-items:center;padding:8px 14px;background:#fff;border:1px solid var(--line);border-radius:10px;color:var(--ink);font-weight:650;text-decoration:none}.page-link:hover{border-color:#a9c9bf;color:var(--brand-deep)}.trust{margin-top:34px;padding-top:22px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}.site-footer{padding:26px 0;border-top:1px solid var(--line);background:#fff;color:#6a7975;font-size:13px}.site-footer .shell{display:flex;justify-content:space-between;gap:20px}.detail-main{padding-block:42px 72px}.breadcrumb{display:flex;align-items:center;gap:8px;margin-bottom:24px;color:var(--muted);font-size:14px}.breadcrumb a{color:var(--brand-deep);font-weight:650;text-decoration:none}.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:24px;align-items:start}.detail-card,.detail-aside{background:#fff;border:1px solid var(--line);border-radius:var(--radius)}.detail-card{padding:34px}.detail-heading{display:flex;align-items:flex-start;gap:17px}.detail-heading .package-icon{width:58px;height:58px;flex:none;font-size:22px}.detail-title{min-width:0}.detail-title h1{font-size:34px;line-height:1.15}.detail-kicker{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:8px}.detail-summary{margin:18px 0 28px;color:var(--muted);font-size:18px}.description{padding-top:26px;border-top:1px solid var(--line);font-size:16px;white-space:pre-line}.description h2{margin:0 0 10px;font-size:18px}.detail-aside{padding:22px;box-shadow:0 10px 30px rgba(28,63,55,.06)}.primary-button{display:flex;min-height:46px;align-items:center;justify-content:center;width:100%;padding:10px 16px;text-decoration:none}.details-list{margin:20px 0 0}.detail-row{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-top:1px solid #e8eeec}.detail-row dt{color:var(--muted)}.detail-row dd{margin:0;font-weight:650;text-align:right}.notice{margin-top:18px;padding:14px 15px;border-radius:12px;background:var(--soft);color:#53625e;font-size:13px}.back-link{display:inline-flex;margin-top:16px;color:var(--brand-deep);font-weight:650;text-decoration:none}.visually-hidden{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid rgba(8,127,111,.35);outline-offset:3px}
@media(max-width:900px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}.detail-grid{grid-template-columns:1fr}.detail-aside{order:-1}.detail-aside .primary-button{width:auto}.details-list{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.detail-row{display:block}.detail-row dd{text-align:left}}
@media(max-width:640px){.shell{width:min(100% - 28px,1180px)}.topbar{height:62px}.hero .shell{padding-block:44px}.hero-copy{font-size:16px}.search{display:grid;grid-template-columns:42px 1fr;padding:5px}.search button{grid-column:1/-1;margin-top:5px}.directory{padding-block:26px 48px}.directory-head{align-items:stretch;flex-direction:column;gap:14px}.filters{width:100%}.filter{display:grid;place-items:center;flex:1;min-height:44px;padding-inline:8px}.cards{grid-template-columns:1fr}.card{min-height:220px}.site-footer .shell{flex-direction:column;gap:4px}.detail-main{padding-block:24px 48px}.detail-card{padding:23px}.detail-heading{align-items:center}.detail-title h1{font-size:28px}.detail-summary{font-size:16px}.detail-aside .primary-button{width:100%}.details-list{grid-template-columns:1fr}.detail-row{display:flex}.detail-row dd{text-align:right}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}.card:hover{transform:none}}
`;

export function renderMarketplaceDirectory(result: MarketplacePage, url: URL): string {
  const search = url.searchParams.get('search')?.trim() ?? '';
  const type = url.searchParams.get('type');
  const cards = result.items.map(packageCard).join('');
  const itemLabel = `${result.page.total} ${result.page.total === 1 ? 'package' : 'packages'}`;
  return page('Marketplace', `
    ${header()}
    <section class="hero"><div class="shell">
      <p class="eyebrow"><span class="eyebrow-dot"></span>AlumniCommons Marketplace</p>
      <h1>Extend your community, your way.</h1>
      <p class="hero-copy">Discover reviewed Modules and Themes built for AlumniCommons networks.</p>
      <form class="search" action="/marketplace" method="get" role="search">
        <span class="search-icon" aria-hidden="true">⌕</span>
        <label class="visually-hidden" for="marketplace-search">Search packages</label>
        <input id="marketplace-search" name="search" value="${escapeHTML(search)}" placeholder="Search Modules and Themes" autocomplete="off">
        ${type === 'module' || type === 'theme' ? `<input type="hidden" name="type" value="${type}">` : ''}
        <button type="submit">Search</button>
      </form>
    </div></section>
    <main class="directory shell">
      <div class="directory-head">
        <div><h2>${search ? `Results for “${escapeHTML(search)}”` : 'Explore packages'}</h2><p class="result-meta">${itemLabel}</p></div>
        <nav class="filters" aria-label="Package type">
          ${filterLink('All', undefined, type, search)}${filterLink('Modules', 'module', type, search)}${filterLink('Themes', 'theme', type, search)}
        </nav>
      </div>
      ${cards ? `<div class="cards">${cards}</div>` : emptyState(search, type)}
      ${pagination(result, url)}
      <p class="trust">Community packages are independently published. Review does not mean AlumniCommons or an external service endorses a package. Review checks package integrity and policy compliance.</p>
    </main>
    ${footer()}
  `);
}

export function renderMarketplacePackage(item: MarketplacePackage): string {
  return page(item.name, `
    ${header()}
    <main class="detail-main shell">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/marketplace">Marketplace</a><span aria-hidden="true">/</span><span>${escapeHTML(item.name)}</span></nav>
      <div class="detail-grid">
        <article class="detail-card">
          <div class="detail-heading">
            ${packageIcon(item.package_type)}
            <div class="detail-title"><div class="detail-kicker"><span class="type-badge">${item.package_type}</span>${item.latest_version ? `<span class="version-badge">v${escapeHTML(item.latest_version)}</span>` : ''}</div><h1>${escapeHTML(item.name)}</h1></div>
          </div>
          <p class="detail-summary">${escapeHTML(item.summary)}</p>
          <div class="description"><h2>About this package</h2><div>${escapeHTML(item.description || item.summary)}</div></div>
        </article>
        <aside class="detail-aside" aria-label="Package details">
          <a class="primary-button" href="/api/v1/marketplace/${encodeURIComponent(item.slug)}/download">Download package</a>
          <dl class="details-list">
            ${detailRow('Type', capitalize(item.package_type))}
            ${detailRow('Version', item.latest_version ? `v${item.latest_version}` : 'Not available')}
            ${detailRow('Publisher', item.owner_name)}
          </dl>
          <p class="notice">Independently published by ${escapeHTML(item.owner_name)}. Marketplace review is not an endorsement. Review permissions before activating third-party code.</p>
          <a class="back-link" href="/marketplace">← Back to Marketplace</a>
        </aside>
      </div>
    </main>
    ${footer()}
  `);
}

function packageCard(item: MarketplacePackage): string {
  return `<article class="card">
    <div class="card-top">${packageIcon(item.package_type)}<span class="type-badge">${item.package_type}</span></div>
    <h3><a href="/marketplace/${encodeURIComponent(item.slug)}">${escapeHTML(item.name)}</a></h3>
    <p class="card-summary">${escapeHTML(item.summary)}</p>
    <div class="card-footer"><strong>${escapeHTML(item.owner_name)}</strong><span>${item.latest_version ? `v${escapeHTML(item.latest_version)}` : 'New'}</span></div>
  </article>`;
}

function packageIcon(type: MarketplacePackage['package_type']): string {
  return `<span class="package-icon" aria-hidden="true">${type === 'module' ? 'M' : 'T'}</span>`;
}

function filterLink(label: string, value: 'module' | 'theme' | undefined, active: string | null, search: string): string {
  const parameters = new URLSearchParams();
  if (value) parameters.set('type', value);
  if (search) parameters.set('search', search);
  const href = `/marketplace${parameters.size ? `?${parameters.toString()}` : ''}`;
  const selected = value === undefined ? active !== 'module' && active !== 'theme' : active === value;
  return `<a class="filter" href="${escapeHTML(href)}"${selected ? ' aria-current="page"' : ''}>${label}</a>`;
}

function emptyState(search: string, type: string | null): string {
  const label = type === 'module' ? 'Modules' : type === 'theme' ? 'Themes' : 'packages';
  return `<section class="empty"><div class="empty-icon" aria-hidden="true">⌕</div><h3>No ${label.toLowerCase()} found</h3><p>${search ? 'Try a shorter search or browse another package type.' : 'Approved community packages will appear here when they are available.'}</p></section>`;
}

function pagination(result: MarketplacePage, url: URL): string {
  const { limit, offset, total } = result.page;
  const links: string[] = [];
  if (offset > 0) links.push(pageLink('← Previous', Math.max(0, offset - limit), url));
  if (offset + limit < total) links.push(pageLink('Next →', offset + limit, url));
  return links.length ? `<nav class="pagination" aria-label="Marketplace pages">${links.join('')}</nav>` : '';
}

function pageLink(label: string, offset: number, url: URL): string {
  const parameters = new URLSearchParams(url.searchParams);
  parameters.set('offset', String(offset));
  return `<a class="page-link" href="/marketplace?${escapeHTML(parameters.toString())}">${label}</a>`;
}

function detailRow(label: string, value: string): string {
  return `<div class="detail-row"><dt>${label}</dt><dd>${escapeHTML(value)}</dd></div>`;
}

function header(): string {
  return `<header class="topbar"><div class="shell"><a class="brand" href="/marketplace" aria-label="AlumniCommons Marketplace home"><span class="brand-mark">AC</span><span>AlumniCommons</span></a><a class="top-link" href="/marketplace">Marketplace</a></div></header>`;
}

function footer(): string {
  return `<footer class="site-footer"><div class="shell"><span>AlumniCommons Marketplace</span><span>Modules and Themes for connected communities.</span></div></footer>`;
}

function page(title: string, content: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Discover Modules and Themes for AlumniCommons."><title>${escapeHTML(title)} · AlumniCommons</title><style>${marketplaceStyles}</style></head><body>${content}</body></html>`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}
