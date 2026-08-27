# Theme and design tokens

## Compact token summary

- Fonts: DM Sans for UI and content; DM Mono for code/technical values. Both use system fallbacks and load through `next/font`.
- Brand/navy: `#102e4a` in the Community authentication and marketing shell.
- Accent/teal: `--accent #0d9488`, hover `#0f766e`, subtle `#f0fdfa`.
- Surfaces: background `#f8fafc`, primary surface `#ffffff`, secondary surface `#f1f5f9`.
- Text: primary `#0f172a`, secondary `#475569`, muted `#94a3b8`.
- Borders: `#e2e8f0` and strong `#cbd5e1`.
- Feedback: destructive `#ef4444`, warning `#f59e0b`, success `#22c55e`.
- Type scale in current UI: 12px eyebrow/metadata, 14–15px form and body text, 16px card/site title, 20px compact headings, 36px desktop auth message.
- Spacing: Tailwind 4 default scale, with compact 8/12/16/20/24px groupings and 44px minimum touch targets.
- Radius: 6px inputs/tabs/buttons, 8–12px dialogs/cards and identity mark.
- Shadows: restrained; form primitives use none or a light shadow, dialogs use a strong elevation, phone dropdown uses `0 10px 24px rgb(15 23 42 / 12%)`.
- Breakpoints: Tailwind defaults; auth layout becomes two columns at `lg` (1024px). Mobile keeps a single full-height white panel.
- Motion: short color transitions; only bounded progress icons spin. Respect user/browser motion preferences where available.
- Tailwind configuration: Tailwind CSS 4 is configured through CSS imports and `@theme`; there is no standalone Tailwind config file.

## Raw sources

### `themes/community/tokens.css`

```css
/* Generated from tokens.json by Core UI. Do not edit. */
:root {
  --font-sans: var(--font-dm-sans, 'DM Sans'), system-ui, sans-serif;
  --font-mono: var(--font-dm-mono, 'DM Mono'), monospace;
  --teal-50: #f0fdfa;
  --teal-100: #ccfbf1;
  --teal-200: #99f6e4;
  --teal-500: #14b8a6;
  --teal-600: #0d9488;
  --teal-700: #0f766e;
  --teal-800: #115e59;
  --background: #f8fafc;
  --surface: #ffffff;
  --surface-2: #f1f5f9;
  --border: #e2e8f0;
  --border-strong: #cbd5e1;
  --accent: #0d9488;
  --accent-hover: #0f766e;
  --accent-subtle: #f0fdfa;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #94a3b8;
  --destructive: #ef4444;
  --warning: #f59e0b;
  --success: #22c55e;
}
```

### `themes/community/theme.json`

```json
{
  "version": 3,
  "settings": {
    "appearanceTools": true,
    "layout": { "contentSize": "1180px", "wideSize": "1440px" }
  },
  "styles": {
    "spacing": { "blockGap": "1.25rem" },
    "typography": { "fontFamily": "system-ui, sans-serif" }
  }
}
```

### `web/src/app/globals.css`

```css
@import 'tailwindcss' source(none);
@source '../';
@source '../../../core/ui/src';
@source '../../../themes/community/src';
@import '@platform/theme-community/tokens.css';
@import 'intl-tel-input/styles';

@theme {
  --font-sans: var(--font-dm-sans, 'DM Sans'), system-ui, sans-serif;
  --font-mono: var(--font-dm-mono, 'DM Mono'), monospace;
}

html {
  scroll-behavior: smooth;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

body {
  font-family: var(--font-sans);
  background-color: var(--background);
  color: var(--text-primary);
}

.login-phone-field {
  --iti-border-color: var(--border-strong);
  --iti-dialcode-color: var(--text-secondary);
  --iti-dropdown-bg: var(--surface);
  --iti-hover-color: var(--surface-2);
}

.login-phone-field .iti {
  width: 100%;
}

.login-phone-field .iti__country-container {
  min-width: 44px;
}

.login-phone-field .iti__selected-country {
  border-radius: 6px 0 0 6px;
}

.login-phone-field .iti__dropdown-content {
  border-radius: 6px;
  box-shadow: 0 10px 24px rgb(15 23 42 / 12%);
}

.login-phone-field .iti__search-input {
  min-height: 44px;
  color: var(--text-primary);
  outline: none;
}

.admin-shell {
  --surface-2: #f0f0f1;
  --border: #dcdcde;
  --border-strong: #c3c4c7;
  --teal-700: #2271b1;
  --teal-600: #2271b1;
  --teal-500: #72aee6;
  --accent-subtle: #f0f6fc;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen-Sans,
    Ubuntu, Cantarell, "Helvetica Neue", sans-serif;
}

.admin-page-header-action > :is(a, button) {
  min-height: 44px;
  border: 1px solid var(--teal-600);
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  color: var(--teal-700);
  font-size: 13px;
  font-weight: 500;
  padding: 0 10px;
}

.admin-page-header-action > :is(a, button):hover {
  border-color: #135e96;
  background: var(--accent-subtle);
  color: #135e96;
}

.admin-list-table:is([data-view='compact'], [data-view='extended']) :is(thead, tfoot) th {
  height: 36px;
  padding: 6px 8px;
  vertical-align: middle;
}

.admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr > :is(td, th) {
  height: 44px;
  padding: 6px 8px;
  vertical-align: top;
}

.admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr {
  border-top: 1px solid var(--border);
}

.admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr:nth-child(even) {
  background: #f6f7f7;
}

.admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr:hover,
.admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr:focus-within {
  background: var(--accent-subtle);
}

.admin-list-table[data-list-id$='-plugins'] tbody > tr.plugin-row--active > :is(td, th) {
  background: #f0f6fc;
}

.admin-list-table[data-list-id$='-plugins'] tbody > tr.plugin-row--active > :first-child {
  box-shadow: inset 4px 0 #2271b1;
}

.admin-list-table[data-list-id$='-plugins'] tbody > tr.plugin-row--active:hover > :is(td, th),
.admin-list-table[data-list-id$='-plugins'] tbody > tr.plugin-row--active:focus-within > :is(td, th) {
  background: #e7f3ff;
}

.admin-list-table {
  min-width: 0;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
}

.admin-list-table table {
  min-width: 100%;
}

.admin-list-sort-button {
  display: flex;
  width: calc(100% + 16px);
  min-height: 36px;
  margin: -6px -8px;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  color: inherit;
  font: inherit;
  text-align: left;
}

.admin-list-sort-button:hover {
  color: var(--teal-700);
}

.admin-list-sort-button:focus-visible {
  outline: 2px solid var(--teal-600);
  outline-offset: -2px;
}

.admin-list-selection-control {
  display: grid;
  min-height: 36px;
  min-width: 36px;
  cursor: pointer;
  place-items: center;
}

.admin-list-selection-control:has(input:disabled) {
  cursor: not-allowed;
  opacity: 0.5;
}

.admin-list-image {
  display: inline-grid;
  flex: none;
  overflow: hidden;
  border: 1px solid var(--border);
  background: #f6f7f7;
  place-items: center;
  vertical-align: middle;
}

.admin-list-status {
  display: inline-flex;
  min-height: 22px;
  align-items: center;
  border: 1px solid var(--border-strong);
  background: #f6f7f7;
  padding: 1px 7px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
}

.admin-list-status[data-tone='info'] {
  border-color: #72aee6;
  background: #f0f6fc;
  color: #135e96;
}

.admin-list-status[data-tone='success'] {
  border-color: #68de7c;
  background: #edfaef;
  color: #116329;
}

.admin-list-status[data-tone='warning'] {
  border-color: #dba617;
  background: #fcf9e8;
  color: #6e4f00;
}

.admin-list-status[data-tone='danger'] {
  border-color: #d63638;
  background: #fcf0f1;
  color: #8a2424;
}

.admin-list-meta {
  display: block;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 18px;
}

.admin-list-skeleton {
  display: block;
  width: min(100%, 160px);
  height: 12px;
  border-radius: 2px;
  background: linear-gradient(90deg, #f0f0f1 25%, #fafafa 50%, #f0f0f1 75%);
  background-size: 200% 100%;
  animation: admin-list-skeleton 1.2s ease-in-out infinite;
}

[data-column-kind='image'] .admin-list-skeleton {
  width: 40px;
  height: 40px;
}

@keyframes admin-list-skeleton {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

.admin-list-primary-action {
  display: inline-flex;
  max-width: 100%;
  min-height: 20px;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  color: var(--teal-700);
  font-weight: 600;
  line-height: 20px;
  overflow-wrap: anywhere;
  text-align: left;
}

.admin-list-primary-line {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 6px;
}

.admin-list-primary-line .admin-list-primary-action {
  display: block;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-list-primary-line .admin-list-meta {
  display: inline;
  flex: 0 0 auto;
  line-height: 20px;
}

.admin-list-primary-action:hover {
  text-decoration: underline;
}

.admin-list-primary-action:focus-visible,
.admin-list-row-actions > :is(a, button):focus-visible {
  outline: 2px solid var(--teal-600);
  outline-offset: 2px;
}

.admin-list-row-actions {
  display: flex;
  min-height: 20px;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 8px;
  font-size: 12px;
  line-height: 20px;
  opacity: 1;
  transition: opacity 150ms ease;
}

.admin-list-row-actions > :is(a, button) {
  display: inline-flex;
  min-height: 20px;
  align-items: center;
}

.admin-list-row-actions > :is(a, button):hover {
  text-decoration: underline;
}

@media (min-width: 640px) {
  .admin-list-table[data-view='compact'] .admin-list-row-actions {
    opacity: 0;
  }

  .admin-list-table tbody > tr:hover .admin-list-row-actions,
  .admin-list-table tbody > tr:focus-within .admin-list-row-actions {
    opacity: 1;
  }
}

.admin-list-table[data-view='grid'] table {
  border-collapse: collapse;
  font-size: 12px;
}

.admin-list-table[data-view='grid'] :is(th, td) {
  border: 1px solid var(--border-strong);
}

.admin-list-table[data-view='grid'] :is(th, td).hidden {
  display: table-cell !important;
}

.admin-list-table[data-view='grid'] :is(thead, tfoot) th {
  height: 32px;
  background: #f0f0f1;
  padding: 4px 7px;
  vertical-align: middle;
  white-space: nowrap;
}

.admin-list-table[data-view='grid'] tbody > tr > :is(td, th) {
  height: 36px;
  background: #fff;
  padding: 4px 7px;
  vertical-align: middle;
}

.admin-list-table[data-view='grid'] [data-column-kind='number'] {
  font-variant-numeric: tabular-nums;
}

.admin-list-table[data-view='grid'] [data-column-kind='actions'] {
  white-space: nowrap;
}

.admin-list-table[data-view='grid'] tbody > tr > :first-child {
  background: #f6f7f7;
}

.admin-list-table[data-view='grid'] tbody > tr:hover > :is(td, th),
.admin-list-table[data-view='grid'] tbody > tr:focus-within > :is(td, th) {
  background: var(--accent-subtle);
}

.admin-list-table[data-view='grid'] [data-column-kind='image'] .admin-list-image {
  width: 32px;
  height: 32px;
}

.admin-list-table[data-view='grid'] .admin-list-sort-button {
  width: calc(100% + 14px);
  min-height: 32px;
  margin: -4px -7px;
  padding: 4px 7px;
}

.admin-list-table[data-variant='grid'] [data-selection] {
  position: sticky;
  left: 0;
  z-index: 5;
  width: 40px;
  min-width: 40px;
  background: #f6f7f7;
}

.admin-list-table[data-variant='grid'] thead [data-selection] {
  z-index: 20;
}

.admin-screen-options-content {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 20px 48px;
}

.admin-screen-options-group {
  min-width: 180px;
  border: 0;
  padding: 0;
}

.admin-screen-options-group legend {
  margin-bottom: 8px;
  color: var(--text-primary);
  font-weight: 600;
}

.admin-screen-options-group label {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  gap: 7px;
  margin-right: 18px;
  color: var(--text-primary);
  cursor: pointer;
}

.admin-screen-options-group input {
  width: 16px;
  height: 16px;
  accent-color: var(--teal-600);
}

.admin-help-panel {
  display: grid;
  grid-template-columns: minmax(130px, 150px) minmax(0, 1fr);
  min-height: 112px;
}

.admin-help-tabs {
  border-right: 1px solid var(--border-strong);
}

.admin-help-tabs button {
  width: 100%;
  min-height: 36px;
  border-left: 2px solid var(--teal-600);
  background: #fff;
  padding: 7px 12px;
  color: var(--text-primary);
  text-align: left;
}

.admin-help-topic {
  max-width: 72rem;
  padding: 6px 20px;
}

@media (min-width: 640px) {
  .admin-page-header-action > :is(a, button) {
    min-height: 32px;
    height: 32px;
  }
}

.admin-rich-editor {
  --baseTextContrast: var(--text-primary);
  border: 1px solid var(--border-strong);
  background: white;
}

.admin-rich-editor [role='toolbar'] {
  min-height: 36px;
  border-bottom: 1px solid var(--border);
  border-radius: 0;
  background: #f6f7f7;
  padding: 2px 4px;
}

.admin-rich-editor-content {
  min-height: 420px;
  padding: 16px;
  color: var(--text-primary);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 16px;
  line-height: 1.6;
}

.admin-rich-editor-content:focus {
  outline: 2px solid var(--teal-600);
  outline-offset: -2px;
}

.admin-rich-editor-content :is(h1, h2, h3, h4, h5, h6) {
  margin: 1em 0 0.5em;
  font-weight: 700;
  line-height: 1.25;
}

.admin-rich-editor-content h1 {
  font-size: 2em;
}

.admin-rich-editor-content h2 {
  font-size: 1.6em;
}

.admin-rich-editor-content h3 {
  font-size: 1.3em;
}

.admin-rich-editor-content :is(ul, ol) {
  margin: 0.75em 0;
  padding-left: 1.75em;
}

.admin-rich-editor-content ul {
  list-style: disc;
}

.admin-rich-editor-content ol {
  list-style: decimal;
}

.admin-rich-editor-content blockquote {
  margin: 1em 0;
  border-left: 4px solid var(--border-strong);
  padding-left: 1em;
  color: var(--text-secondary);
}

.admin-rich-editor-content table {
  width: 100%;
  border-collapse: collapse;
}

.admin-rich-editor-content :is(th, td) {
  border: 1px solid var(--border-strong);
  padding: 6px 8px;
}

.admin-rich-editor-content th {
  background: #f6f7f7;
  font-weight: 600;
}

.admin-rich-editor-content a {
  color: var(--teal-700);
  text-decoration: underline;
}

@media (max-width: 639px) {
  .admin-list-primary-action,
  .admin-list-row-actions > :is(a, button),
  .admin-list-selection-control,
  .admin-list-sort-button {
    min-height: 44px;
  }

  .admin-rich-editor [role='toolbar'] {
    min-height: 44px;
    overflow-x: auto;
    flex-wrap: nowrap;
  }

  .admin-rich-editor-content {
    min-height: 300px;
    padding: 12px;
  }
}

@media (max-width: 767px) {
  .admin-list-table[data-view='grid'] table {
    min-width: 760px !important;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) {
    overflow: visible;
    border: 0;
    background: transparent;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) table,
  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody {
    display: block;
    width: 100%;
    min-width: 0 !important;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) thead,
  .admin-list-table:is([data-view='compact'], [data-view='extended']) tfoot {
    display: none;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody {
    display: grid;
    gap: 8px;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
    min-height: 0;
    border: 1px solid var(--border-strong);
    background: white;
    padding: 12px;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr:nth-child(even) {
    background: white;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr > :is(td, th) {
    display: block !important;
    width: auto;
    height: auto;
    padding: 0;
    text-align: left;
    overflow-wrap: anywhere;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr > [data-primary] {
    grid-column: 1 / -1;
    min-width: 0;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr > [data-column-kind='actions'] {
    grid-column: 1 / -1;
    border-top: 1px solid var(--border);
    margin-top: 4px;
    padding-top: 4px !important;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr > [data-selection] {
    position: absolute;
    left: 6px;
    top: 6px;
    z-index: 1;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr:has([data-selection]) > [data-primary] {
    min-height: 44px;
    padding-left: 44px;
  }

  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr > [data-label]::before {
    display: block;
    margin-bottom: 2px;
    color: var(--text-secondary);
    content: attr(data-label);
    font-size: 11px;
    font-weight: 600;
    line-height: 1.3;
  }
}

@media (max-width: 639px) {
  .admin-help-panel {
    grid-template-columns: minmax(0, 1fr);
  }

  .admin-help-tabs {
    border-right: 0;
    border-bottom: 1px solid var(--border-strong);
  }

  .admin-help-topic {
    padding: 12px 2px 4px;
  }

  .admin-list-bottom-controls > :last-child,
  .admin-list-pagination {
    min-width: 0;
    max-width: 100%;
  }

  .admin-list-pagination {
    flex-wrap: wrap;
  }

  .admin-list-pagination > span {
    flex: 1 1 auto;
  }

  .admin-list-pagination > :is(button) {
    flex: 1 1 auto;
  }
}

@media (max-width: 479px) {
  .admin-list-table:is([data-view='compact'], [data-view='extended']) tbody > tr {
    grid-template-columns: minmax(0, 1fr);
  }
}

::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: var(--border-strong, #cbd5e1);
  border-radius: 3px;
}

::-webkit-scrollbar-thumb:hover {
  background: var(--text-muted, #94a3b8);
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }

  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
  }
}

/* Keep the shared asset picker focused; Uppy owns editing, not page layout. */
.asset-picker-dashboard .uppy-Dashboard-inner {
  border: 0;
  border-radius: 0;
  background: #fff;
}

.asset-picker-dashboard .uppy-Dashboard-AddFiles,
.asset-picker-dashboard .uppy-Dashboard-dropFilesHereHint {
  border: 0 !important;
}

.asset-picker-dashboard .uppy-Dashboard-AddFiles-title {
  color: #1d2327;
  font-size: 15px;
  line-height: 1.45;
}

.asset-picker-dashboard .uppy-Dashboard-browse {
  color: var(--teal-700, #2271b1);
  font-weight: 600;
}

.asset-picker-dashboard .uppy-Dashboard-note {
  color: #646970;
  font-size: 12px;
}

.asset-picker-dashboard--active .uppy-Dashboard-inner {
  border: 1px solid var(--border, #dcdcde);
}
```

### `web/postcss.config.mjs`

```js
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};

export default config;
```

### `web/next.config.mjs`

```js
/** @param {NodeJS.ProcessEnv | Record<string, string | undefined>} environment */
export function createNextConfig(environment = process.env) {
  /** @type {import('next').NextConfig} */
  const nextConfig = {
    distDir: environment.NEXT_DIST_DIR || '.next',
    typescript: {
      tsconfigPath: environment.NEXT_TSCONFIG_PATH || 'tsconfig.json',
      // Type checking is a cached Turbo prerequisite for production builds.
      ignoreBuildErrors: true,
    },
    cacheMaxMemorySize: 16 * 1024 * 1024,
    transpilePackages: [
      '@platform/api',
      '@platform/ui',
      '@platform/api-client',
      '@platform/theme-community',
      '@platform/field',
    ],
    experimental: {
      // Keep Next on the CLI path; the repository runs the authoritative check-types task first.
      useTypeScriptCli: true,
    },
    // Dev-server origin protection for the canonical development Site domains.
    allowedDevOrigins: [
      'localhost',
      'platform.localhost',
      'my.ateb.localhost',
      'www.ateb.localhost',
      'my.tecnaa.localhost',
      'www.tecnaa.localhost',
      'myn.atebd.com',
      'new.atebd.com',
      'myn.tecnaa.org',
      'new.tecnaa.org',
      'new.platform.com',
    ],
    async headers() {
      return [
        {
          source: '/:sitePath*/login',
          headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
        },
      ];
    },
  };

  return nextConfig;
}

export default createNextConfig();
```
