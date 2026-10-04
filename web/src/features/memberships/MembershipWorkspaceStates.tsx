import { Button, ErrorState, LoadingState } from '@platform/ui';
import { useAdminTranslations } from '../../components/admin-v2/adminLocalization';
import type { MembershipServiceError } from './types';

export function MembershipPermissionState({ scope }: { scope: 'Platform' | 'Network' }) {
  const __ = useAdminTranslations();
  return (
    <div className="grid min-h-72 place-items-center border border-[var(--border-strong)] bg-[var(--surface)] p-6 text-center">
      <div className="max-w-md">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{__('Membership settings unavailable')}</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
          {__('Your account cannot manage membership settings for this {scope}.', { scope: __(scope) })}
        </p>
      </div>
    </div>
  );
}

export function MembershipLoadingState({ label }: { label: string }) {
  const __ = useAdminTranslations();
  return <LoadingState message={__('Loading {label}…', { label: __(label).toLowerCase() })} />;
}

export function MembershipErrorState({
  error,
  title,
  onRetry,
}: {
  error: Error;
  title: string;
  onRetry: () => void;
}) {
  const __ = useAdminTranslations();
  const serviceError = error as MembershipServiceError;
  if (['network_unavailable', 'request_timeout'].includes(serviceError.code ?? '')) {
    return (
      <div className="border-l-4 border-[var(--warning-border)] bg-[var(--warning-surface)] px-4 py-3 text-sm text-[var(--warning)]" role="alert">
        <p className="font-semibold">{__('You appear to be offline')}</p>
        <p className="mt-1">{__('Reconnect, then try loading this workspace again.')}</p>
        <Button className="mt-3 rounded-none" size="sm" variant="outline" onClick={onRetry}>{__('Try again')}</Button>
      </div>
    );
  }
  return <ErrorState title={__(title)} onRetry={onRetry} />;
}

export function MembershipMutationNotice({
  error,
  success,
}: {
  error: Error | null;
  success: string;
}) {
  const __ = useAdminTranslations();
  if (error) {
    const code = (error as MembershipServiceError).code;
    const message = code === 'revision_conflict'
      ? 'This record changed while you were editing. Your draft is preserved; reload the latest record and compare before saving.'
      : code === 'capability_required'
        ? 'Your administration access changed before this action could be saved.'
        : code === 'membership_conflict'
          ? 'This record is still in use. Move the affected memberships before removing it.'
          : code === 'membership_ineligible'
            ? 'This user does not meet the selected membership plan’s eligibility rules.'
            : ['network_unavailable', 'request_timeout'].includes(code ?? '')
              ? 'The result was not confirmed. Try again; this retry safely uses the same command.'
              : 'The change could not be saved. Review the details and try again.';
    return <p className="mb-3 border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">{__(message)}</p>;
  }
  if (success) {
    return <p className="mb-3 border-l-4 border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm text-[var(--success)]" role="status">{__(success)}</p>;
  }
  return null;
}

export function StatusPill({ label, tone }: { label: string; tone: 'positive' | 'warning' | 'neutral' }) {
  const __ = useAdminTranslations();
  const className = tone === 'positive'
    ? 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success)]'
    : tone === 'warning'
      ? 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning)]'
      : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-primary)]';
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${className}`}>{__(label)}</span>;
}
