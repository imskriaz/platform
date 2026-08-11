import { LoadingState } from '@alumnicommons/ui';

export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
      aria-busy="true"
    >
      <LoadingState message="Loading AlumniCommons Platform…" />
    </div>
  );
}
