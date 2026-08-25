import { Button, ErrorState, LoadingState } from '@alumnicommons/ui';
import type { ProfileServiceError } from './types';

export function ProfilePermissionState({ scope }: { scope: 'Platform' | 'Network' }) {
  return (
    <div className="grid min-h-72 place-items-center border border-[var(--border-strong)] bg-white p-6 text-center">
      <div className="max-w-md">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Profile settings unavailable</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
          Your account cannot manage Profile settings for this {scope}.
        </p>
      </div>
    </div>
  );
}

export function ProfileLoadingState({ label }: { label: string }) {
  return <LoadingState message={`Loading ${label.toLowerCase()}…`} />;
}

export function ProfileErrorState({ error, title, onRetry }: {
  error: Error;
  title: string;
  onRetry: () => void;
}) {
  const serviceError = error as ProfileServiceError;
  if (['network_unavailable', 'request_timeout'].includes(serviceError.code ?? '')) {
    return (
      <div className="border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="alert">
        <p className="font-semibold">You appear to be offline</p>
        <p className="mt-1">Reconnect, then try loading this workspace again.</p>
        <Button className="mt-3 rounded-none" size="sm" variant="outline" onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  return <ErrorState title={title} onRetry={onRetry} />;
}

export function ProfileMutationNotice({ error, success }: { error: Error | null; success: string }) {
  if (error) {
    const code = (error as ProfileServiceError).code;
    const message = code === 'revision_conflict'
      ? 'This record changed while you were editing. Your draft is preserved; reload the latest record and compare before saving.'
      : code === 'capability_required'
        ? 'Your administration access changed before this action could be saved.'
        : code === 'membership_conflict'
          ? 'This type is still in use. Move the affected members before removing it.'
          : ['network_unavailable', 'request_timeout'].includes(code ?? '')
            ? 'The result was not confirmed. Try again to confirm or repeat the change.'
            : 'The change could not be saved. Review the details and try again.';
    return <p className="mb-3 border-l-4 border-red-600 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{message}</p>;
  }
  if (success) {
    return <p className="mb-3 border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">{success}</p>;
  }
  return null;
}

export function StatusPill({ label, tone }: { label: string; tone: 'positive' | 'warning' | 'neutral' }) {
  const className = tone === 'positive'
    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
    : tone === 'warning'
      ? 'border-amber-300 bg-amber-50 text-amber-950'
      : 'border-slate-300 bg-slate-50 text-slate-700';
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${className}`}>{label}</span>;
}
