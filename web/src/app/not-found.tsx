'use client';

import { SitePageChrome, useSitePresentation } from '@/components/SiteChrome';
import { SiteLink as Link } from '@/components/SitePathProvider';

export default function NotFound() {
  const { theme, __ } = useSitePresentation();
  return (
    <SitePageChrome>
      <theme.Page title={__('Page not found')} template="not-found">
        <div className="space-y-4 text-center">
          <p className="text-sm text-[var(--text-secondary,#646970)]">
            {__('The page you are looking for does not exist or may have moved.')}
          </p>
          <Link href="/" className="text-sm font-medium text-[var(--accent,#2271b1)] underline">
            {__('Return to website')}
          </Link>
        </div>
      </theme.Page>
    </SitePageChrome>
  );
}
