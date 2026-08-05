'use client';

import { useEffect } from 'react';
import { ErrorState } from '@alumnicommons/ui';

/**
 * Route-level error boundary (Next.js App Router).
 * Catches render errors in the route subtree and offers a retry.
 * Closes audit gap C14/C15 — no route-level error boundary existed.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error('AlumniCommons route error:', error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <ErrorState
        title="Something went wrong"
        error={error}
        onRetry={reset}
      />
    </div>
  );
}
