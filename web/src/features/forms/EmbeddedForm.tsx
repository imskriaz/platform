"use client";

import {
  defaultValueForField,
  flattenFields,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValue,
  type FieldValueMap,
} from "@platform/field";
import { Button, ErrorState, Input, SchemaForm } from "@platform/ui";
import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SiteLink as Link } from "@/components/SitePathProvider";
import { FormApiError, getFormDraft, saveFormDraft } from "./api";
import { decodeFieldValueKey, encodeFieldValueKey } from '@platform/ui/form-occurrences';
import { createFormDraftToken, formDraftExpiry } from '@platform/api-client/form-draft-policy';
import { usePublicForm, useSubmitForm } from "./hooks";
import { prepareFormResponse } from "./model";
import type { FormConfirmation, SubmitFormResult } from "./types";
import { resolveFormConfirmation } from './confirmationModel';
import { usePublicLocalization } from '@/components/PublicLocalization';
import type { MessageTranslator } from '@/lib/messageTranslator';

export function EmbeddedForm({ formId }: { formId: string }) {
  const { translate: __, locale } = usePublicLocalization();
  const query = usePublicForm(formId);
  const [values, setValues] = useState<FieldValueMap>({});
  const [loadedRevision, setLoadedRevision] = useState("");
  const [result, setResult] = useState<SubmitFormResult>();
  const [templateError, setTemplateError] = useState<Error>();
  const [draftPending, setDraftPending] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [resumeLink, setResumeLink] = useState('');
  const [draftRecovery, setDraftRecovery] = useState(false);
  const [draftSignIn, setDraftSignIn] = useState(false);
  const mounted = useRef(true);
  const draftToken = useRef<string | undefined>(undefined);
  const draftVersion = useRef('');
  const draftAbort = useRef<AbortController | undefined>(undefined);
  const submittedConfirmation = useRef<FormConfirmation | undefined>(undefined);
  const submit = useSubmitForm(formId, { onSuccess: (receipt) => {
    draftToken.current = undefined;
    draftVersion.current = '';
    setResumeLink('');
    setDraftMessage('');
    setDraftRecovery(false);
    setDraftSignIn(false);
    updateResumeLocation();
    setResult(receipt);
  } });
  const [returnTo, setReturnTo] = useState('/');
  const idempotency = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );

  useEffect(() => {
    mounted.current = true;
    setReturnTo(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    return () => { mounted.current = false; draftAbort.current?.abort(); };
  }, []);

  const loadSavedAnswers = useCallback((token: string) => {
    const controller = new AbortController();
    draftAbort.current = controller;
    setDraftPending(true);
    const deadline = window.setTimeout(() => controller.abort(), 30_000);
    void getFormDraft(formId, token, controller.signal).then((draft) => {
      if (controller.signal.aborted || draftAbort.current !== controller) return;
      const restored: Record<string, FieldValue | undefined> = {};
      for (const answer of draft.answers) restored[encodeFieldValueKey(answer.field_key, answer.occurrence_path)] = answer.value;
      draftToken.current = token;
      draftVersion.current = draft.version;
      setValues(restored);
      setDraftRecovery(false);
      setDraftSignIn(false);
      setDraftMessage(__('Your saved answers are ready. Review them before submitting.'));
    }).catch((error) => {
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
  }, [formId, __]);

  useEffect(() => {
    if (!query.data || loadedRevision) return;
    setValues(
      defaultValues(query.data.schema.groups as FieldGroupDefinition[]),
    );
    setLoadedRevision(query.data.revision);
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
  }, [formId, loadedRevision, query.data, __, loadSavedAnswers]);

  useEffect(() => {
    if (!query.data || !loadedRevision || result || submit.isPending || query.data.revision === loadedRevision) return;
    const fields = new Set(flattenFields(query.data.schema.groups).map((field) => field.key));
    setValues((current) => Object.fromEntries(Object.entries(current).filter(([key]) => fields.has(decodeFieldValueKey(key).fieldKey))));
    setLoadedRevision(query.data.revision);
    idempotency.current = undefined;
    submittedConfirmation.current = undefined;
  }, [loadedRevision, query.data, result, submit.isPending]);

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
    if (!query.data?.save_and_continue || draftPending || submit.isPending || draftRecovery) return;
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
      setDraftMessage(__('Your answers are saved until {expires}. Keep this link and sign in with the same account to continue.', { expires: new Date(saved.expires_at).toLocaleDateString(locale) }));
    } catch (error) {
      if (!mounted.current || draftAbort.current !== controller) return;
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
  ) : result ? (
      <SubmissionSuccess
      confirmation={submittedConfirmation.current ?? { type: "message", message: query.data.confirmation_message }}
      onAnother={() => {
        setResult(undefined);
        setTemplateError(undefined);
        submit.reset();
        idempotency.current = undefined;
        submittedConfirmation.current = undefined;
        setValues(
          defaultValues(query.data!.schema.groups as FieldGroupDefinition[]),
        );
      }}
    />
  ) : (
    <>
      {draftMessage && <p className="mb-3 text-sm" role="status">{draftMessage}</p>}
      {resumeLink && <label className="mb-4 block text-sm">{__('Resume link')}<Input className="mt-1 w-full" readOnly value={resumeLink} onFocus={(event) => event.currentTarget.select()} /></label>}
      {draftSignIn && <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className="mb-3 inline-flex min-h-11 items-center underline">{__('Sign in again')}</Link>}
      {(draftRecovery || (submit.error instanceof FormApiError && submit.error.status === 409 && draftToken.current)) && <Button type="button" variant="outline" className="mb-3" onClick={() => {
        submit.reset();
        draftToken.current = undefined;
        draftVersion.current = '';
        setResumeLink('');
        setDraftMessage('');
        setDraftRecovery(false);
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
      <SchemaForm
        schema={query.data.schema as FieldSchemaDefinition}
        values={values}
        pending={submit.isPending || draftPending}
        actions={
          <><Button type="submit" disabled={submit.isPending || draftPending}>
            {submit.isPending
              ? __('Submitting…')
              : query.data.submit_label || __("Submit")}
          </Button>{query.data.save_and_continue && <Button type="button" variant="outline" disabled={submit.isPending || draftPending || draftRecovery} onClick={() => void saveProgress()}>{draftPending ? __('Saving answers…') : __('Save and continue')}</Button>}{draftPending && <Button type="button" variant="outline" onClick={() => draftAbort.current?.abort()}>{__('Cancel')}</Button>}</>
        }
        onValuesChange={(nextValues) => {
          submit.reset();
          setTemplateError(undefined);
          setValues(nextValues);
        }}
        onSubmit={(nextValues) => {
          let prepared: ReturnType<typeof prepareFormResponse>;
          try { prepared = prepareFormResponse(query.data!.schema as FieldSchemaDefinition, nextValues); }
          catch (error) { setTemplateError(error instanceof Error ? error : new Error('Invalid response')); return; }
          const input = {
            revision: query.data!.revision,
            answers: prepared.answers,
          };
          const fingerprint = JSON.stringify(input);
          if (
            !idempotency.current ||
            idempotency.current.fingerprint !== fingerprint
          ) {
            try {
              submittedConfirmation.current = resolveFormConfirmation(query.data!, prepared.values);
              setTemplateError(undefined);
            } catch (error) {
              setTemplateError(error instanceof Error ? error : new Error('Invalid confirmation template'));
              return;
            }
            idempotency.current = { fingerprint, key: crypto.randomUUID() };
          }
          submit.mutate({ input, idempotencyKey: idempotency.current.key, draftToken: draftToken.current, draftVersion: draftVersion.current });
        }}
      />
    </>
  );

  return <section aria-label={query.data?.name ?? __("Form")}>{query.data?.description && <p className="mb-4 text-sm leading-6 text-slate-600">{query.data.description}</p>}{content}</section>;
}

export function SubmissionSuccess({
  confirmation,
  onAnother,
  preview = false,
  translate,
}: {
  confirmation: FormConfirmation;
  onAnother: () => void;
  preview?: boolean;
  translate?: MessageTranslator;
}) {
  const { translate: publicTranslate } = usePublicLocalization();
  const __ = translate ?? publicTranslate;
  useEffect(() => {
    if (preview || confirmation.type !== "redirect" || !confirmation.url) return;
    window.location.assign(confirmation.url);
  }, [confirmation, preview]);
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
      {preview && confirmation.type !== 'message' ? <p className="mt-4 break-all text-sm">{confirmation.type === 'page' ? confirmation.page : confirmation.url}</p> : confirmation.type === "page" && confirmation.page && <Link href={confirmation.page} className="mt-4 inline-flex min-h-11 items-center font-semibold text-teal-700 underline underline-offset-2">{__('Continue')}</Link>}
      <Button
        type="button"
        variant="outline"
        className="mt-6"
        onClick={onAnother}
      >
        {__("Submit another response")}
      </Button>
    </section>
  );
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
    error instanceof FormApiError && error.status === 409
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
