import { LoadingState } from '@alumnicommons/ui';

/**
 * Route-level loading UI (Next.js App Router).
 * Shown automatically for any suspended route segment.
 * Closes audit gap C14 — no route-level loading boundary existed.
 */
export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <LoadingState message="Loading AlumniCommons Platform…" />
    </div>
  );
}
