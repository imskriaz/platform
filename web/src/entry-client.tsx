import { createRoot, hydrateRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { createApplicationRouter } from './router';
import { createApplicationQueryClient, type ApplicationBootstrap } from './lib/applicationBootstrap';
import ErrorPage from './app/error';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/dm-mono/400.css';
import '@fontsource/dm-mono/500.css';
import './app/globals.css';
import './app/appearance.css';
import '@platform/ui/theme-surfaces.css';
import '@platform/plugin-ui-sdk/ui.css';

// Resolve the persisted/system preference before React hydrates so the first
// painted frame uses the same palette as the hydrated application.
try {
  const stored = window.localStorage.getItem('platform:appearance-mode');
  const preference = stored === 'dark' || stored === 'light' || stored === 'system' ? stored : 'system';
  const resolved = preference === 'dark' || (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  document.documentElement.dataset.appearanceMode = resolved;
  document.documentElement.dataset.appearancePreference = preference;
} catch {
  document.documentElement.dataset.appearanceMode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.appearancePreference = 'system';
}

const root = document.getElementById('root');
const data = document.getElementById('platform-bootstrap');
if (!root || !data?.textContent) throw new Error('Application bootstrap is unavailable.');
const bootstrap = JSON.parse(data.textContent) as ApplicationBootstrap;
const client = createApplicationQueryClient(bootstrap.queryState);
try {
  const router = await createApplicationRouter(bootstrap, client);
  const application = hydrateRoot(root, <RouterProvider router={router} />);
  if (import.meta.hot) import.meta.hot.dispose(() => { application.unmount(); router.dispose(); client.clear(); });
} catch {
  client.clear();
  // A stale release or interrupted chunk download gets an explicit recovery action.
  createRoot(root).render(<ErrorPage reset={() => window.location.reload()} />);
}
