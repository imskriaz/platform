"use client";

import {
  defaultValueForField,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValue,
  type FieldValueMap,
} from "@alumnicommons/field";
import { Button, ErrorState, SchemaForm } from "@alumnicommons/ui";
import { CheckCircle2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SiteLink as Link } from "@/components/SitePathProvider";
import { FormApiError } from "./api";
import { usePublicForm, useSubmitForm } from "./hooks";
import { formAnswers } from "./model";
import type { SubmitFormResult } from "./types";

export function EmbeddedForm({ formId }: { formId: string }) {
  const query = usePublicForm(formId);
  const [values, setValues] = useState<FieldValueMap>({});
  const [loadedRevision, setLoadedRevision] = useState("");
  const [result, setResult] = useState<SubmitFormResult>();
  const submit = useSubmitForm(formId, { onSuccess: setResult });
  const [returnTo, setReturnTo] = useState('/');
  const idempotency = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );

  useEffect(() => {
    setReturnTo(`${window.location.pathname}${window.location.search}${window.location.hash}`);
  }, []);

  useEffect(() => {
    if (!query.data || loadedRevision) return;
    setValues(
      defaultValues(query.data.schema.groups as FieldGroupDefinition[]),
    );
    setLoadedRevision(query.data.revision);
  }, [loadedRevision, query.data]);

  if (query.error instanceof FormApiError && query.error.status === 401) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-center">
        <p className="text-sm text-slate-700">Sign in to complete this form.</p>
        <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className="mt-3 inline-flex min-h-11 items-center font-semibold text-teal-700 underline underline-offset-2">Sign in</Link>
      </div>
    );
  }
  if (
    query.error instanceof FormApiError &&
    [403, 404].includes(query.error.status)
  ) {
    return <p className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">This form is not available.</p>;
  }

  const content = query.isLoading ? (
    <div
      className="rounded-xl border border-slate-200 bg-white px-4 py-14 text-center text-sm text-slate-500"
      role="status"
    >
      Loading form…
    </div>
  ) : query.error || !query.data ? (
    <ErrorState title="Form unavailable" onRetry={() => query.refetch()} />
  ) : result ? (
    <SubmissionSuccess
      message={query.data.confirmation_message}
      onAnother={() => {
        setResult(undefined);
        submit.reset();
        idempotency.current = undefined;
        setValues(
          defaultValues(query.data!.schema.groups as FieldGroupDefinition[]),
        );
      }}
    />
  ) : (
    <>
      {submit.error && (
        <SubmissionError
          error={submit.error}
          returnTo={returnTo}
          onRetry={() => {
            const stale =
              submit.error instanceof FormApiError &&
              submit.error.status === 409;
            submit.reset();
            if (stale) query.refetch();
          }}
        />
      )}
      <SchemaForm
        schema={query.data.schema as FieldSchemaDefinition}
        values={values}
        pending={submit.isPending}
        actions={
          <Button type="submit" disabled={submit.isPending}>
            {submit.isPending
              ? "Submitting…"
              : query.data.submit_label || "Submit"}
          </Button>
        }
        onValuesChange={(nextValues) => {
          submit.reset();
          setValues(nextValues);
        }}
        onSubmit={(nextValues) => {
          const input = {
            revision: query.data!.revision,
            answers: formAnswers(nextValues),
          };
          const fingerprint = JSON.stringify(input);
          if (
            !idempotency.current ||
            idempotency.current.fingerprint !== fingerprint
          ) {
            idempotency.current = { fingerprint, key: crypto.randomUUID() };
          }
          submit.mutate({ input, idempotencyKey: idempotency.current.key });
        }}
      />
    </>
  );

  return <section aria-label={query.data?.name ?? "Form"}>{query.data?.description && <p className="mb-4 text-sm leading-6 text-slate-600">{query.data.description}</p>}{content}</section>;
}

function SubmissionSuccess({
  message,
  onAnother,
}: {
  message?: string;
  onAnother: () => void;
}) {
  return (
    <section
      className="rounded-xl border border-emerald-200 bg-white px-5 py-10 text-center sm:px-8"
      role="status"
    >
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">
        <CheckCircle2 aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-2xl font-semibold text-slate-950">
        Response received
      </h1>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">
        {message?.trim() || "Thank you. Your response has been received."}
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-6"
        onClick={onAnother}
      >
        Submit another response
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
  const message =
    error instanceof FormApiError && error.status === 409
      ? "This form changed while you were completing it. Reload the form, review the latest questions, and submit again."
      : error instanceof FormApiError && error.status === 401
        ? "Your sign-in expired. Sign in again before submitting."
        : "Your response was not submitted. Your answers are still here, so you can try again.";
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
          Sign in again
        </Link>
      ) : (
        <button
          type="button"
          className="mt-2 min-h-11 font-semibold underline underline-offset-2"
          onClick={onRetry}
        >
          Review and try again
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
