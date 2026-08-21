'use client';

import { ApiError, useRequestOtp, useVerifyOtp } from '@alumnicommons/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@alumnicommons/ui';
import {
  ArrowRight,
  Check,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { OtpCodeInput } from './OtpCodeInput';

export function OtpLogin({ siteName, onSignedIn }: { siteName: string; onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [verificationOpen, setVerificationOpen] = useState(false);
  const requestOtp = useRequestOtp({
    onSuccess: (result) => {
      setEmail(result.email);
      setDevelopmentCode(result.dev_code ?? '');
      setCode(result.dev_code ?? '');
      setVerificationOpen(true);
    },
  });
  const verifyOtp = useVerifyOtp({ onSuccess: onSignedIn });

  function changeEmail() {
    setVerificationOpen(false);
    setCode('');
    setDevelopmentCode('');
    requestOtp.reset();
    verifyOtp.reset();
  }

  function resendCode() {
    if (requestOtp.isPending) return;
    setCode('');
    setDevelopmentCode('');
    verifyOtp.reset();
    requestOtp.mutate(email);
  }

  return (
    <LoginFrame siteName={siteName}>
      <div className="mb-8">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--teal-700)]">
          Member sign in
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-[2.15rem]">
          Welcome back
        </h1>
        <p className="mt-3 max-w-md text-[15px] leading-6 text-slate-600">
          Enter the email connected to your account. We’ll send you a secure one-time code.
        </p>
      </div>

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          requestOtp.mutate(email);
        }}
      >
        <label className="block text-sm font-semibold text-slate-800">
          Email address
          <span className="relative mt-2 block">
            <Mail
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-400"
            />
            <Input
              autoComplete="email"
              autoFocus
              className="h-12 rounded-lg pl-11 text-[15px] sm:h-12"
              disabled={requestOtp.isPending}
              inputMode="email"
              placeholder="you@example.com"
              required
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                requestOtp.reset();
              }}
            />
          </span>
        </label>

        {requestOtp.error && (
          <AuthAlert>{authErrorMessage(requestOtp.error, 'request')}</AuthAlert>
        )}

        <Button className="h-12 w-full rounded-lg text-[15px] shadow-sm sm:h-12" disabled={requestOtp.isPending} type="submit">
          {requestOtp.isPending ? (
            <><LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />Sending code…</>
          ) : (
            <>Continue with email<ArrowRight className="ml-2 size-4" aria-hidden="true" /></>
          )}
        </Button>
      </form>

      <div className="mt-8 border-t border-slate-200 pt-6">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ShieldCheck className="size-[18px] text-[var(--teal-700)]" aria-hidden="true" />
          Secure, passwordless access
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          This code expires after 10 minutes and works only once. Signing in here won’t sign you out anywhere else.
        </p>
      </div>

      <Dialog open={verificationOpen} onOpenChange={(open) => !open && changeEmail()}>
        <DialogContent
          className="max-w-[430px] rounded-xl"
          closeDisabled={verifyOtp.isPending}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader className="px-6 py-5 pr-14">
            <div className="mb-4 grid size-11 place-items-center rounded-full bg-teal-50 text-[var(--teal-700)]">
              <KeyRound className="size-5" aria-hidden="true" />
            </div>
            <DialogTitle className="text-xl">Check your email</DialogTitle>
            <DialogDescription className="mt-2 leading-6">
              Enter the six-digit code sent to <strong className="font-semibold text-slate-800">{email}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              verifyOtp.mutate({ email, code });
            }}
          >
            <DialogBody className="px-6 py-5">
              {developmentCode && (
                <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  Local test code: <strong>{developmentCode}</strong>
                </p>
              )}
              <OtpCodeInput
                autoFocus
                disabled={verifyOtp.isPending}
                value={code}
                onChange={(value) => {
                  setCode(value);
                  verifyOtp.reset();
                }}
              />
              {verifyOtp.error && (
                <div className="mt-4">
                  <AuthAlert>{authErrorMessage(verifyOtp.error, 'verify')}</AuthAlert>
                </div>
              )}
              {requestOtp.error && (
                <div className="mt-4">
                  <AuthAlert>{authErrorMessage(requestOtp.error, 'resend')}</AuthAlert>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <button
                  className="inline-flex min-h-11 items-center font-semibold text-[var(--teal-700)] hover:text-[var(--teal-800)] hover:underline disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
                  disabled={requestOtp.isPending || verifyOtp.isPending}
                  type="button"
                  onClick={resendCode}
                >
                  <RefreshCw className={`mr-2 size-4 ${requestOtp.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {requestOtp.isPending ? 'Sending…' : 'Resend code'}
                </button>
                <button
                  className="min-h-11 font-medium text-slate-600 hover:text-slate-950 hover:underline disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
                  disabled={requestOtp.isPending || verifyOtp.isPending}
                  type="button"
                  onClick={changeEmail}
                >
                  Change email
                </button>
              </div>
            </DialogBody>

            <DialogFooter className="px-6 py-4">
              <Button
                className="w-full rounded-lg"
                disabled={code.length !== 6 || verifyOtp.isPending}
                type="submit"
              >
                {verifyOtp.isPending ? (
                  <><LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />Signing in…</>
                ) : 'Sign in'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </LoginFrame>
  );
}

export function LoginLoadingState({ siteName }: { siteName: string }) {
  return (
    <LoginFrame siteName={siteName}>
      <div aria-live="polite" role="status">
        <div className="grid size-12 place-items-center rounded-full bg-teal-50 text-[var(--teal-700)]">
          <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
        </div>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-950">Opening your destination</h1>
        <p className="mt-3 text-[15px] leading-6 text-slate-600">Please wait while we finish signing you in.</p>
      </div>
    </LoginFrame>
  );
}

export function LoginErrorState({ siteName, error, onRetry, onRestart }: {
  siteName: string;
  error: string;
  onRetry: () => void;
  onRestart: () => void;
}) {
  return (
    <LoginFrame siteName={siteName}>
      <div className="grid size-12 place-items-center rounded-full bg-red-50 text-red-700">
        <LockKeyhole className="size-6" aria-hidden="true" />
      </div>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-950">We couldn’t sign you in</h1>
      <div className="mt-3"><AuthAlert>{error}</AuthAlert></div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button className="rounded-lg" type="button" onClick={onRetry}>Try again</Button>
        <Button className="rounded-lg" type="button" variant="outline" onClick={onRestart}>Start again</Button>
      </div>
    </LoginFrame>
  );
}

function LoginFrame({ siteName, children }: { siteName: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[minmax(0,1.08fr)_minmax(500px,0.92fr)]">
      <section className="relative hidden min-h-screen overflow-hidden bg-slate-950 px-12 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-20 xl:py-16">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_15%,rgba(20,184,166,0.28),transparent_34%),radial-gradient(circle_at_82%_78%,rgba(14,116,144,0.2),transparent_38%)]" aria-hidden="true" />
        <div className="absolute -bottom-36 -right-28 size-[430px] rounded-full border border-white/10" aria-hidden="true" />
        <div className="absolute -bottom-16 -right-6 size-[250px] rounded-full border border-white/10" aria-hidden="true" />

        <div className="relative flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-teal-500 font-semibold text-slate-950 shadow-lg shadow-teal-950/20" aria-hidden="true">
            {siteInitial(siteName)}
          </span>
          <span className="text-lg font-semibold tracking-tight">{siteName}</span>
        </div>

        <div className="relative max-w-xl pb-10">
          <div className="mb-6 grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/10 backdrop-blur-sm">
            <ShieldCheck className="size-6 text-teal-300" aria-hidden="true" />
          </div>
          <h2 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            Your community,<br />one secure step away.
          </h2>
          <p className="mt-6 max-w-lg text-base leading-7 text-slate-300">
            Sign in to reconnect, share updates, and stay close to the people and stories that matter.
          </p>
          <div className="mt-9 flex items-center gap-3 text-sm text-slate-300">
            <span className="grid size-6 place-items-center rounded-full bg-teal-400/15 text-teal-300"><Check className="size-4" aria-hidden="true" /></span>
            No password to remember
          </div>
        </div>

        <p className="relative text-xs text-slate-500">Secure access for {siteName}</p>
      </section>

      <section className="flex min-h-screen items-start justify-center px-5 py-10 sm:px-10 sm:py-12 lg:items-center lg:px-12 lg:py-10 xl:px-20">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <span className="grid size-10 place-items-center rounded-xl bg-[var(--teal-600)] font-semibold text-white" aria-hidden="true">
              {siteInitial(siteName)}
            </span>
            <span className="font-semibold tracking-tight text-slate-950">{siteName}</span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

function AuthAlert({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm leading-5 text-red-800" role="alert">
      {children}
    </p>
  );
}

function authErrorMessage(error: ApiError, action: 'request' | 'resend' | 'verify'): string {
  if (error.status === 429) {
    return action === 'verify'
      ? 'Too many attempts. Request a new code to continue.'
      : 'Please wait a moment before requesting another code.';
  }
  if (error.code === 'invalid_credentials') {
    return action === 'verify'
      ? 'That code is incorrect or has expired. Check the code and try again.'
      : 'Use the email address connected to your account.';
  }
  if (error.code === 'request_timeout') return 'This is taking longer than expected. Please try again.';
  return action === 'verify'
    ? 'We couldn’t verify that code. Please try again.'
    : 'We couldn’t send a code right now. Please try again.';
}

function siteInitial(siteName: string): string {
  return siteName.trim().charAt(0).toUpperCase() || 'A';
}
