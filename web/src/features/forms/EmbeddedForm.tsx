"use client";

import {
  defaultValueForField,
  flattenFields,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValue,
  type FieldValueMap,
} from "@platform/field";
import { Button, ErrorState, Input, SchemaForm, type FormInputBinding } from "@platform/ui";
import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from 'react-router';
import { SiteLink as Link } from "@/components/SitePathProvider";
import { FormApiError, getFormDraft, getFormReceipt, getPublicForm, saveFormDraft } from "./api";
import { useQueryClient } from '@tanstack/react-query';
import { decodeFieldValueKey, encodeFieldValueKey } from '@platform/ui/form-occurrences';
import { createFormDraftToken, formDraftExpiry } from '@platform/api-client/form-draft-policy';
import { formQueryKeys, usePublicForm, useSubmitForm } from "./hooks";
import { prepareFormResponse } from "./model";
import type { FormConfirmation, SubmitFormInput, SubmitFormResult } from "./types";
import { usePublicLocalization } from '@/components/PublicLocalization';
import type { MessageTranslator } from '@/lib/messageTranslator';
import { FormAttachments, formAttachmentControls } from './attachmentControl';
import { forgetFormAttachmentCommands } from './attachmentRecovery';
import { useSiteBasePath } from '@/components/SitePathProvider';
import { useCustomiserFrameMode } from '@/lib/useCustomiserFrameMode';
import { FormEmbedLoading, PageFormPreview } from './PageFormBlock';

export function EmbeddedForm({ formId, inputBindings = [] }: { formId: string; inputBindings?: readonly FormInputBinding[] }) {
  const frameMode = useCustomiserFrameMode();
  if (frameMode === 'pending') return <FormEmbedLoading />;
  if (frameMode === 'preview') return <PageFormPreview key={formId} formId={formId} inputBindings={inputBindings} />;
  return <RespondentForm key={formId} formId={formId} inputBindings={inputBindings} />;
}

function RespondentForm({ formId, inputBindings }: { formId: string; inputBindings: readonly FormInputBinding[] }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const { translate: __, locale } = usePublicLocalization();
  const siteBasePath = useSiteBasePath();
  const [receiptPhase, setReceiptPhase] = useState<'initializing' | 'idle' | 'checking' | 'uncertain' | 'submitting'>('initializing');
  const [receiptMessage, setReceiptMessage] = useState('');
  const [receiptSignIn, setReceiptSignIn] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [values, setValues] = useState<FieldValueMap>({});
  const [loadedRevision, setLoadedRevision] = useState("");
  const [result, setResult] = useState<SubmitFormResult>();
  const query = usePublicForm(formId, { enabled: receiptPhase === 'idle' && !result });
  const unavailable = query.data !== undefined && query.data.availability !== 'open';
  const [templateError, setTemplateError] = useState<Error>();
  const [draftPending, setDraftPending] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [resumeLink, setResumeLink] = useState('');
  const [draftRecovery, setDraftRecovery] = useState(false);
  const [draftReview, setDraftReview] = useState<number | undefined>(undefined);
  const [draftNeedsSave, setDraftNeedsSave] = useState(false);
  const [draftSignIn, setDraftSignIn] = useState(false);
  const [attachmentPending, setAttachmentPending] = useState(false);
  const attachmentBusy = useRef(new Set<string>());
  const updateAttachmentBusy = useCallback((key: string, busy: boolean) => {
    if (busy) attachmentBusy.current.add(key);
    else attachmentBusy.current.delete(key);
    setAttachmentPending(attachmentBusy.current.size > 0);
  }, []);
  const mounted = useRef(true);
  const draftToken = useRef<string | undefined>(undefined);
  const draftVersion = useRef('');
  const draftAbort = useRef<AbortController | undefined>(undefined);
  const receiptKey = useRef<string | undefined>(undefined);
  const receiptAbort = useRef<AbortController | undefined>(undefined);
  const submissionAbort = useRef<AbortController | undefined>(undefined);
  const submissionBusy = useRef(false);
  const pendingSubmission = useRef<{ input: SubmitFormInput; idempotencyKey: string; draftToken?: string; draftVersion?: string; attempts: number } | undefined>(undefined);
  const honeypot = useRef<HTMLInputElement>(null);
  const acceptReceipt = useCallback((receipt: SubmitFormResult, fromLookup: boolean) => {
    if (!mounted.current || receipt.submission_key !== receiptKey.current) return;
    receiptAbort.current?.abort();
    draftToken.current = undefined;
    draftVersion.current = '';
    setResumeLink('');
    setDraftMessage('');
    setDraftRecovery(false);
    setDraftReview(undefined);
    setDraftNeedsSave(false);
    setDraftSignIn(false);
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    fragment.delete(`form-draft-${formId}`);
    url.hash = fragment.toString();
    try { window.history.replaceState(window.history.state, '', url); } catch { /* The receipt key is already retained; clearing its draft fragment can wait. */ }
    setReturnTo(`${url.pathname}${url.search}${url.hash}`);
    pendingSubmission.current = undefined;
    try { forgetFormAttachmentCommands(window.sessionStorage, siteBasePath, formId); } catch { /* durable attachment lifecycle remains server-owned */ }
    setRecovered(fromLookup);
    setReceiptMessage('');
    setReceiptSignIn(false);
    setReceiptPhase('idle');
    setResult(receipt);
  }, [formId, siteBasePath]);
  const submit = useSubmitForm(formId, {
    onSuccess: (receipt, variables) => {
      if (variables.idempotencyKey !== receiptKey.current) return;
      submissionBusy.current = false;
      acceptReceipt(receipt, false);
    },
    onError: (error, variables) => {
      if (!mounted.current || variables.idempotencyKey !== receiptKey.current) return;
      submissionBusy.current = false;
      if (error instanceof FormApiError && [400, 401, 403, 404, 409, 422].includes(error.status) && pendingSubmission.current?.attempts === 1) {
        receiptKey.current = undefined;
        pendingSubmission.current = undefined;
        try { updateReceiptLocation(); } catch { /* A rejected first write has no accepted receipt to recover. */ }
        setReceiptPhase('idle');
        if (error instanceof FormApiError && error.code === 'form_unavailable') void query.refetch();
      } else {
        setReceiptMessage(__('We could not confirm your response. Check again before starting another response.'));
        setReceiptSignIn(error instanceof FormApiError && error.status === 401);
        setReceiptPhase('uncertain');
      }
    },
  });
  const [returnTo, setReturnTo] = useState('/');
  const idempotency = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );

  useEffect(() => {
    mounted.current = true;
    setReturnTo(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    return () => { mounted.current = false; draftAbort.current?.abort(); receiptAbort.current?.abort(); submissionAbort.current?.abort(); };
  }, []);

  const loadReceipt = useCallback((key: string) => {
    receiptAbort.current?.abort();
    const controller = new AbortController();
    receiptAbort.current = controller;
    setReceiptPhase('checking');
    setReceiptMessage('');
    setReceiptSignIn(false);
    void getFormReceipt(formId, key, controller.signal).then((receipt) => {
      if (controller.signal.aborted || receiptAbort.current !== controller || receiptKey.current !== key) return;
      acceptReceipt(receipt, true);
    }).catch((error) => {
      if (!mounted.current || receiptAbort.current !== controller || receiptKey.current !== key) return;
      setReceiptSignIn(error instanceof FormApiError && error.status === 401);
      setReceiptMessage(error instanceof FormApiError && error.status === 401
        ? __('Sign in with the same account to recover your response.')
        : error instanceof FormApiError && error.status === 409
          ? __('This older response has no saved confirmation. Check your entries before starting another response.')
          : __('We could not confirm your response. Check again before starting another response.'));
      setReceiptPhase('uncertain');
    });
  }, [formId, __, acceptReceipt]);

  useEffect(() => {
    const restore = () => {
      const key = new URLSearchParams(window.location.hash.slice(1)).get(`form-receipt-${formId}`)?.toLowerCase();
      if (!key || key === receiptKey.current) return;
      submissionAbort.current?.abort();
      draftAbort.current?.abort();
      pendingSubmission.current = undefined;
      submissionBusy.current = false;
      receiptKey.current = key;
      setResult(undefined);
      loadReceipt(key);
    };
    restore();
    window.addEventListener('hashchange', restore);
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('hashchange', restore);
      window.removeEventListener('popstate', restore);
    };
  }, [formId, loadReceipt, location.key]);

  useEffect(() => {
    if (receiptPhase !== 'initializing') return;
    const key = new URLSearchParams(window.location.hash.slice(1)).get(`form-receipt-${formId}`)?.toLowerCase();
    if (!key) { setReceiptPhase('idle'); return; }
    if (key === receiptKey.current) return;
    receiptKey.current = key;
    loadReceipt(key);
  }, [formId, receiptPhase, loadReceipt]);

  const loadSavedAnswers = useCallback((token: string, review = false) => {
    draftAbort.current?.abort();
    const controller = new AbortController();
    draftAbort.current = controller;
    setDraftPending(true);
    const deadline = window.setTimeout(() => controller.abort(), 30_000);
    void (async () => {
      let current = query.data;
      if (review) {
        await queryClient.cancelQueries({ queryKey: formQueryKeys.publicDetail(formId) });
        current = await getPublicForm(formId, controller.signal);
      }
      const draft = await getFormDraft(formId, token, controller.signal);
      if (controller.signal.aborted || draftAbort.current !== controller) return;
      if (!current || draft.current_revision !== current.revision) throw new FormApiError(409, 'form_revision_conflict');
      if (!review && (draft.revision !== draft.current_revision || draft.omitted_answer_count > 0)) {
        setDraftReview(draft.omitted_answer_count);
        setDraftRecovery(true);
        setDraftMessage(__('This form changed since your answers were saved. Review the current form before continuing.'));
        return;
      }
      const restored: Record<string, FieldValue | undefined> = {};
      for (const answer of draft.answers) restored[encodeFieldValueKey(answer.field_key, answer.occurrence_path)] = answer.value;
      draftToken.current = token;
      draftVersion.current = draft.version;
      setValues(restored);
      setLoadedRevision(current.revision);
      if (review) queryClient.setQueryData(formQueryKeys.publicDetail(formId), current);
      setDraftReview(undefined);
      setDraftNeedsSave(draft.revision !== draft.current_revision);
      setDraftRecovery(false);
      setDraftRecovery(false);
      setDraftSignIn(false);
      setDraftMessage(draft.revision !== draft.current_revision
        ? __('Your compatible answers are restored. Review the form, then save your answers before submitting.')
        : __('Your saved answers are ready. Review them before submitting.'));
    })().catch((error) => {
      if (!mounted.current || draftAbort.current !== controller) return;
      setDraftRecovery(true);
      setDraftSignIn(error instanceof FormApiError && error.status === 401);
      setDraftMessage(error instanceof FormApiError && error.status === 401
        ? __('Your sign-in expired. Sign in again to resume your saved answers.')
        : __('Your saved answers could not be loaded. Reload to retry, or start a new saved response with the answers shown here.'));
    }).finally(() => {
      window.clearTimeout(deadline);
      if (mounted.current && draftAbort.current === controller) setDraftPending(false);
    });
  }, [formId, __, query.data, queryClient]);

  useEffect(() => {
    if (!query.data || loadedRevision || receiptPhase !== 'idle' || result) return;
    setValues(
      defaultValues(query.data.schema.groups as FieldGroupDefinition[]),
    );
    setLoadedRevision(query.data.revision);
    if (draftToken.current) setDraftNeedsSave(true);
    const token = new URLSearchParams(window.location.hash.slice(1)).get(`form-draft-${formId}`);
    if (!token || !query.data.save_and_continue) return;
    if (formDraftExpiry(token) === null) {
      setDraftRecovery(true);
      setDraftMessage(__('This saved response has expired. Start a new saved response to keep your current answers.'));
      return;
    }
    draftToken.current = token;
    setResumeLink(window.location.href);
    loadSavedAnswers(token);
  }, [formId, loadedRevision, query.data, __, loadSavedAnswers, receiptPhase, result]);

  useEffect(() => {
    if (!query.data || !loadedRevision || result || receiptPhase !== 'idle' || submit.isPending || query.data.revision === loadedRevision) return;
    const fields = new Set(flattenFields(query.data.schema.groups).map((field) => field.key));
    setValues((current) => Object.fromEntries(Object.entries(current).filter(([key]) => fields.has(decodeFieldValueKey(key).fieldKey))));
    setLoadedRevision(query.data.revision);
    idempotency.current = undefined;
  }, [loadedRevision, query.data, result, submit.isPending, receiptPhase]);

  function updateReceiptLocation(key?: string) {
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (key) fragment.set(`form-receipt-${formId}`, key);
    else fragment.delete(`form-receipt-${formId}`);
    url.hash = fragment.toString();
    window.history.replaceState(window.history.state, '', url);
    setReturnTo(`${url.pathname}${url.search}${url.hash}`);
  }

  function sendPendingSubmission() {
    const pending = pendingSubmission.current;
    if (!pending || submissionBusy.current) return;
    receiptAbort.current?.abort();
    const controller = new AbortController();
    submissionAbort.current = controller;
    submissionBusy.current = true;
    pending.attempts++;
    setReceiptPhase('submitting');
    submit.mutate({ ...pending, signal: controller.signal });
  }

  function startAnotherResponse() {
    try { updateReceiptLocation(); }
    catch {
      setReceiptMessage(__('We could not confirm your response. Check again before starting another response.'));
      return;
    }
    receiptAbort.current?.abort();
    submissionAbort.current?.abort();
    receiptKey.current = undefined;
    pendingSubmission.current = undefined;
    submissionBusy.current = false;
    idempotency.current = undefined;
    setResult(undefined);
    setTemplateError(undefined);
    setReceiptMessage('');
    setReceiptSignIn(false);
    submit.reset();
    setReceiptPhase('idle');
    if (result) { setLoadedRevision(''); setValues({}); }
  }

  function updateResumeLocation(token?: string) {
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (token) fragment.set(`form-draft-${formId}`, token);
    else fragment.delete(`form-draft-${formId}`);
    url.hash = fragment.toString();
    window.history.replaceState(window.history.state, '', url);
    setReturnTo(`${url.pathname}${url.search}${url.hash}`);
    return url.href;
  }

  const saveProgress = async () => {
    if (!query.data?.save_and_continue || unavailable || draftPending || submit.isPending || draftRecovery || attachmentBusy.current.size || receiptPhase !== 'idle') return;
    if (draftToken.current && formDraftExpiry(draftToken.current) === null) {
      setDraftRecovery(true);
      setDraftMessage(__('This saved response has expired. Start a new saved response to keep your current answers.'));
      return;
    }
    const controller = new AbortController();
    draftAbort.current = controller;
    draftToken.current ??= createFormDraftToken();
    setDraftPending(true);
    setDraftMessage('');
    setDraftSignIn(false);
    const deadline = window.setTimeout(() => controller.abort(), 30_000);
    try {
      // Retain identity before dispatch so reload after a lost receipt resumes the same write.
      setResumeLink(updateResumeLocation(draftToken.current));
      const saved = await saveFormDraft(formId, { revision: query.data.revision, answers: prepareFormResponse(query.data.schema as FieldSchemaDefinition, values, true).answers }, draftToken.current, draftVersion.current, controller.signal);
      if (!mounted.current || draftAbort.current !== controller) return;
      draftVersion.current = saved.version;
      setDraftNeedsSave(false);
      setDraftMessage(__('Your answers are saved until {expires}. Keep this link and sign in with the same account to continue.', { expires: new Date(saved.expires_at).toLocaleDateString(locale) }));
    } catch (error) {
      if (!mounted.current || draftAbort.current !== controller) return;
      if (error instanceof FormApiError && error.code === 'form_unavailable') {
        setDraftMessage(availabilityMessage(error.message, __));
        void query.refetch();
        return;
      }
      if (error instanceof FormApiError && [400, 404, 409].includes(error.status)) setDraftRecovery(true);
      setDraftSignIn(error instanceof FormApiError && error.status === 401);
      setDraftMessage(error instanceof FormApiError && error.status === 401
        ? __('Your sign-in expired. Sign in again before saving your answers.')
        : __('Your answers could not be saved. They are still here; try again. If another tab changed this saved response, reload it or start a new saved response.'));
    } finally {
      window.clearTimeout(deadline);
      if (mounted.current && draftAbort.current === controller) setDraftPending(false);
    }
  };

  if (result) return <SubmissionSuccess confirmation={result.confirmation} recovered={recovered} onAnother={startAnotherResponse} />;

  if (receiptPhase === 'initializing' || receiptPhase === 'checking' || receiptPhase === 'uncertain') return <section className="border border-[var(--border)] bg-[var(--surface)] p-5" aria-label={__('Response recovery')}>
    <p role="status" className="text-sm">{receiptPhase === 'uncertain' ? receiptMessage : __('Checking your response…')}</p>
    {receiptPhase === 'uncertain' && <p className="mt-2 text-sm text-[var(--text-secondary)]">{__('Your earlier response may have been received. Starting another can create a duplicate.')}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      {receiptPhase === 'checking' && <Button type="button" variant="outline" onClick={() => receiptAbort.current?.abort()}>{__('Cancel')}</Button>}
      {receiptPhase === 'uncertain' && receiptKey.current && <Button type="button" variant="outline" onClick={() => loadReceipt(receiptKey.current!)}>{__('Check again')}</Button>}
      {receiptPhase === 'uncertain' && pendingSubmission.current && <Button type="button" variant="outline" onClick={sendPendingSubmission}>{__('Retry the same response')}</Button>}
      {receiptPhase === 'uncertain' && <Button type="button" variant="outline" onClick={startAnotherResponse}>{__('Review and start another response')}</Button>}
      {receiptSignIn && <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className="inline-flex min-h-11 items-center underline">{__('Sign in again')}</Link>}
    </div>
  </section>;

  if (query.error instanceof FormApiError && query.error.status === 401) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-center">
        <p className="text-sm text-slate-700">{__('Sign in to complete this form.')}</p>
        <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className="mt-3 inline-flex min-h-11 items-center font-semibold text-teal-700 underline underline-offset-2">{__('Sign in')}</Link>
      </div>
    );
  }
  if (
    query.error instanceof FormApiError &&
    [403, 404].includes(query.error.status)
  ) {
    return <p className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">{__('This form is not available.')}</p>;
  }

  const content = query.isLoading ? (
    <div
      className="rounded-xl border border-slate-200 bg-white px-4 py-14 text-center text-sm text-slate-500"
      role="status"
    >
      {__('Loading form…')}
    </div>
  ) : query.error || !query.data ? (
    <ErrorState title={__("Form unavailable")} onRetry={() => query.refetch()} />
  ) : (
    <>
      {unavailable && <div className="mb-3 border border-[var(--border)] bg-[var(--surface)] p-3 text-sm" role="status">
        <p>{availabilityMessage(query.data.availability, __)}</p>
        <Button type="button" variant="outline" className="mt-2" disabled={query.isFetching} onClick={() => void query.refetch()}>{__('Check availability')}</Button>
      </div>}
      {draftMessage && <p className="mb-3 text-sm" role="status">{draftMessage}</p>}
      {draftReview !== undefined && <div className="mb-3 border border-[var(--border)] p-3 text-sm" role="region" aria-label={__('Review saved answers')}>
        {draftReview > 0 && <p className="mb-2">{__('Some saved answers cannot be restored because their fields changed or are no longer available. Omitted answers: {count}', { count: draftReview })}</p>}
        <Button type="button" variant="outline" disabled={draftPending || submit.isPending} onClick={() => loadSavedAnswers(draftToken.current!, true)}>{__('Review current form')}</Button>
      </div>}
      {resumeLink && <label className="mb-4 block text-sm">{__('Resume link')}<Input className="mt-1 w-full" readOnly value={resumeLink} onFocus={(event) => event.currentTarget.select()} /></label>}
      {draftSignIn && <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className="mb-3 inline-flex min-h-11 items-center underline">{__('Sign in again')}</Link>}
      {(draftRecovery || (submit.error instanceof FormApiError && submit.error.status === 409 && submit.error.code !== 'form_unavailable' && draftToken.current)) && <Button type="button" variant="outline" className="mb-3" onClick={() => {
        submit.reset();
        draftToken.current = undefined;
        draftVersion.current = '';
        setResumeLink('');
        setDraftMessage('');
        setDraftRecovery(false);
        setDraftReview(undefined);
        setDraftNeedsSave(false);
        updateResumeLocation();
      }}>{__('Start a new saved response')}</Button>}
      {(draftRecovery || (submit.error instanceof FormApiError && submit.error.status === 409)) && draftToken.current && <Button type="button" variant="outline" className="mb-3 ml-2" disabled={draftPending || submit.isPending} onClick={() => { submit.reset(); loadSavedAnswers(draftToken.current!); }}>{__('Load saved answers')}</Button>}
      {(submit.error || templateError) && (
        <SubmissionError
          error={submit.error ?? templateError!}
          returnTo={returnTo}
          onRetry={() => {
            const stale =
              submit.error instanceof FormApiError &&
              submit.error.status === 409;
            submit.reset();
            setTemplateError(undefined);
            if (stale) query.refetch();
          }}
        />
      )}
      <FormAttachments formId={formId} revision={query.data.revision} onBusy={updateAttachmentBusy}><SchemaForm
        inputBindings={inputBindings}
        controls={formAttachmentControls}
        translate={__}
        disabled={unavailable}
        schema={query.data.schema as FieldSchemaDefinition}
        values={values}
        pending={submit.isPending || draftPending}
        actions={
          <><Button type="submit" disabled={unavailable || submit.isPending || draftPending || attachmentPending || draftNeedsSave || draftRecovery}>
            {submit.isPending
              ? __('Submitting…')
              : query.data.submit_label || __("Submit")}
          </Button>{query.data.save_and_continue && <Button type="button" variant="outline" disabled={unavailable || submit.isPending || draftPending || attachmentPending || draftRecovery} onClick={() => void saveProgress()}>{draftPending ? __('Saving answers…') : __('Save and continue')}</Button>}{draftPending && <Button type="button" variant="outline" onClick={() => draftAbort.current?.abort()}>{__('Cancel')}</Button>}{submit.isPending && <Button type="button" variant="outline" onClick={() => submissionAbort.current?.abort()}>{__('Cancel')}</Button>}<input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden" /></>
        }
        onValuesChange={(nextValues) => {
          if (unavailable || submissionBusy.current || receiptPhase !== 'idle') return;
          submit.reset();
          setTemplateError(undefined);
          setValues(nextValues);
        }}
        onSubmit={(nextValues) => {
          if (unavailable || submissionBusy.current || receiptPhase !== 'idle' || draftPending || attachmentBusy.current.size || draftNeedsSave || draftRecovery) return;
          let prepared: ReturnType<typeof prepareFormResponse>;
          try { prepared = prepareFormResponse(query.data!.schema as FieldSchemaDefinition, nextValues); }
          catch (error) { setTemplateError(error instanceof Error ? error : new Error('Invalid response')); return; }
          const input = {
            revision: query.data!.revision,
            answers: prepared.answers,
            ...(query.data!.spam_protection?.honeypot ? { honeypot: honeypot.current?.value ?? '' } : {}),
          };
          const fingerprint = JSON.stringify(input);
          if (!idempotency.current || idempotency.current.fingerprint !== fingerprint) idempotency.current = { fingerprint, key: crypto.randomUUID() };
          try { updateReceiptLocation(idempotency.current.key); }
          catch (error) { setTemplateError(error instanceof Error ? error : new Error('Response recovery unavailable')); return; }
          receiptKey.current = idempotency.current.key;
          pendingSubmission.current = { input, idempotencyKey: idempotency.current.key, draftToken: draftToken.current, draftVersion: draftVersion.current, attempts: 0 };
          sendPendingSubmission();
        }}
      /></FormAttachments>
    </>
  );

  return <section aria-label={query.data?.name ?? __("Form")}>{query.data?.description && <p className="mb-4 text-sm leading-6 text-slate-600">{query.data.description}</p>}{content}</section>;
}

export function SubmissionSuccess({
  confirmation,
  onAnother,
  preview = false,
  recovered = false,
  translate,
}: {
  confirmation: FormConfirmation;
  onAnother: () => void;
  preview?: boolean;
  recovered?: boolean;
  translate?: MessageTranslator;
}) {
  const { translate: publicTranslate } = usePublicLocalization();
  const __ = translate ?? publicTranslate;
  useEffect(() => {
    if (preview || recovered || confirmation.type !== "redirect" || !confirmation.url) return;
    window.location.assign(confirmation.url);
  }, [confirmation, preview, recovered]);
  return (
    <section
      className="rounded-xl border border-emerald-200 bg-white px-5 py-10 text-center sm:px-8"
      role="status"
    >
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">
        <CheckCircle2 aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-2xl font-semibold text-slate-950">
        {__("Response received")}
      </h1>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">
        {confirmation.message?.trim() || __("Thank you. Your response has been received.")}
      </p>
      {preview && confirmation.type !== 'message' && <p className="mt-4 break-all text-sm">{confirmation.type === 'page' ? confirmation.page : confirmation.url}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
      {!preview && ((confirmation.type === 'page' && confirmation.page) || (recovered && confirmation.type === 'redirect' && confirmation.url)) && <Link href={confirmation.type === 'page' ? confirmation.page! : confirmation.url!} className="inline-flex min-h-11 items-center font-semibold text-teal-700 underline underline-offset-2">{__('Continue')}</Link>}
      <Button
        type="button"
        variant="outline"
        onClick={onAnother}
      >
        {__("Submit another response")}
      </Button>
      </div>
    </section>
  );
}

function availabilityMessage(reason: string | undefined, __: MessageTranslator): string {
  if (reason === 'not_open') return __('This form is not accepting responses yet. Your answers are still here.');
  if (reason === 'limit_reached') return __('This form has reached its response limit. Your answers are still here.');
  return __('This form is closed. Your answers are still here.');
}

function SubmissionError({
  error,
  returnTo,
  onRetry,
}: {
  error: Error;
  returnTo: string;
  onRetry: () => void;
}) {
  const { translate: __ } = usePublicLocalization();
  const message =
    error instanceof FormApiError && error.code === 'form_unavailable'
      ? availabilityMessage(error.message, __)
      : error instanceof FormApiError && error.status === 409
      ? __("This form changed while you were completing it. Reload the form, review the latest questions, and submit again.")
      : error instanceof FormApiError && error.status === 401
        ? __("Your sign-in expired. Sign in again before submitting.")
        : __("Your response was not submitted. Your answers are still here, so you can try again.");
  const expired = error instanceof FormApiError && error.status === 401;
  return (
    <div
      className="mb-4 border-l-4 border-red-600 bg-red-50 px-4 py-3 text-sm text-red-900"
      role="alert"
    >
      <p>{message}</p>
      {expired ? (
        <Link
          href={`/login?next=${encodeURIComponent(returnTo)}`}
          className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
        >
          {__("Sign in again")}
        </Link>
      ) : (
        <button
          type="button"
          className="mt-2 min-h-11 font-semibold underline underline-offset-2"
          onClick={onRetry}
        >
          {__("Review and try again")}
        </button>
      )}
    </div>
  );
}

function defaultValues(groups: readonly FieldGroupDefinition[]): FieldValueMap {
  const values: Record<string, FieldValue | undefined> = {};

  function visit(group: FieldGroupDefinition, repeatedAncestor: boolean) {
    const repeated = repeatedAncestor || group.repeat !== undefined;
    if (!repeated) {
      for (const field of [...group.fields].sort(
        (left, right) => left.sort_order - right.sort_order,
      )) {
        if (!field.repeat)
          values[field.key] = defaultValueForField(field, values);
      }
    }
    for (const child of [...group.groups].sort(
      (left, right) => left.sort_order - right.sort_order,
    )) {
      visit(child, repeated);
    }
  }

  for (const group of [...groups].sort(
    (left, right) => left.sort_order - right.sort_order,
  ))
    visit(group, false);
  return values;
}
