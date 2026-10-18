'use client';

import { ErrorState, LoadingState, type BlockRendererProps, type FormInputBinding } from '@platform/ui';
import { useAdminTranslations } from '@/components/admin-v2/adminLocalization';
import { useAdminForm } from './hooks';
import { EmbeddedForm } from './EmbeddedForm';
import { FormRespondentPreview } from './FormRespondentPreview';
import { useCustomiserFrameMode } from '@/lib/useCustomiserFrameMode';

/** Forms owns referenced definitions, authorization, attachments and submission. */
export default function PageFormBlock({ block, context, children, inputBindings = [] }: BlockRendererProps & { inputBindings?: readonly FormInputBinding[] }) {
  const frameMode = useCustomiserFrameMode();
  const id = block.content.form_id;
  const valid = typeof id === 'string' && /^[1-9][0-9]{0,18}$/u.test(id) && BigInt(id) <= 9_223_372_036_854_775_807n;
  if (!valid) return <>{context.mode !== 'public' && <MissingForm />}{children}</>;
  if (context.mode === 'public' && frameMode === 'pending') return <><FormEmbedLoading />{children}</>;
  return <>{context.mode === 'public' && frameMode === 'public' ? <EmbeddedForm formId={id} inputBindings={inputBindings} /> : <PageFormPreview formId={id} inputBindings={inputBindings} />}{children}</>;
}

function MissingForm() {
  const __ = useAdminTranslations();
  return <p role="status">{__('Choose a valid form to embed.')}</p>;
}

export function PageFormPreview({ formId, inputBindings = [] }: { formId: string; inputBindings?: readonly FormInputBinding[] }) {
  const __ = useAdminTranslations();
  const query = useAdminForm(formId);
  if (query.error || query.isFetched && !query.data) return <ErrorState title={__('Form unavailable')} onRetry={() => query.refetch()} />;
  if (!query.data || query.isLoading) return <LoadingState message={__('Loading form…')} />;
  return <FormRespondentPreview key={`${formId}:${query.data.revision}`} draft={query.data} inputBindings={inputBindings} />;
}

export function FormEmbedLoading() {
  const __ = useAdminTranslations();
  return <LoadingState message={__('Loading form…')} />;
}
