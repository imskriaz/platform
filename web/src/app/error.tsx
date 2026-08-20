'use client';

import { ErrorState } from '@alumnicommons/ui';

export default function Error({
  reset,
}: {
  reset: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <ErrorState
        title="Something went wrong"
        onRetry={reset}
      />
    </div>
  );
}
