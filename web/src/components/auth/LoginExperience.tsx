'use client';

import {
  ApiError,
  useRequestOtp,
  useVerifyOtp,
  useVerifyPassword,
} from '@alumnicommons/api-client';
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
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { OtpCodeInput } from './OtpCodeInput';

type IdentityType = 'phone' | 'email';
type SignInMode = 'otp' | 'password';

export function OtpLogin({ siteName, onSignedIn }: { siteName: string; onSignedIn: () => void }) {
  const [identityType, setIdentityType] = useState<IdentityType>('phone');
  const [identities, setIdentities] = useState<Record<IdentityType, string>>({ phone: '', email: '' });
  const [mode, setMode] = useState<SignInMode>('otp');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [code, setCode] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [verificationOpen, setVerificationOpen] = useState(false);
  const identity = identities[identityType];

  const requestOtp = useRequestOtp({
    onSuccess: (result) => {
      setIdentities((current) => ({ ...current, [result.identity_type]: result.identity }));
      setDevelopmentCode(result.dev_code ?? '');
      setCode(result.dev_code ?? '');
      setVerificationOpen(true);
    },
  });
  const verifyOtp = useVerifyOtp({ onSuccess: onSignedIn });
  const verifyPassword = useVerifyPassword({ onSuccess: onSignedIn });
  const busy = requestOtp.isPending || verifyOtp.isPending || verifyPassword.isPending;

  function resetErrors() {
    requestOtp.reset();
    verifyOtp.reset();
    verifyPassword.reset();
  }

  function selectIdentityType(nextType: IdentityType) {
    if (busy || nextType === identityType) return;
    setIdentityType(nextType);
    resetErrors();
  }

  function selectMode(nextMode: SignInMode) {
    if (busy) return;
    setMode(nextMode);
    setPassword('');
    setPasswordVisible(false);
    resetErrors();
  }

  function closeVerification() {
    if (verifyOtp.isPending) return;
    setVerificationOpen(false);
    setCode('');
    setDevelopmentCode('');
    resetErrors();
  }

  function resendCode() {
    if (requestOtp.isPending) return;
    setCode('');
    setDevelopmentCode('');
    verifyOtp.reset();
    requestOtp.mutate({ identity_type: identityType, identity });
  }

  function selectAlternative(nextType?: IdentityType, nextMode: SignInMode = 'otp') {
    closeVerification();
    if (nextType) setIdentityType(nextType);
    setMode(nextMode);
  }

  return (
    <LoginFrame siteName={siteName}>
      <h1 className="mb-3 text-2xl font-semibold tracking-tight text-slate-950">Sign in</h1>

      <p className="mb-5 text-sm leading-5 text-slate-600">
        Use the phone number or email address connected to your account.
      </p>

      <div className="grid grid-cols-2" aria-label="Sign-in identity">
        <IdentityTab
          active={identityType === 'phone'}
          disabled={busy}
          icon={<Phone className="size-4" aria-hidden="true" />}
          label="Phone"
          onClick={() => selectIdentityType('phone')}
        />
        <IdentityTab
          active={identityType === 'email'}
          disabled={busy}
          icon={<Mail className="size-4" aria-hidden="true" />}
          label="Email"
          onClick={() => selectIdentityType('email')}
        />
      </div>

      <form
        className="mt-3 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (mode === 'otp') {
            requestOtp.mutate({ identity_type: identityType, identity });
          } else {
            verifyPassword.mutate({ identity_type: identityType, identity, password });
          }
        }}
      >
        <IdentityField
          disabled={busy}
          identityType={identityType}
          value={identity}
          onChange={(value) => {
            setIdentities((current) => ({ ...current, [identityType]: value }));
            resetErrors();
          }}
        />

        {mode === 'password' && (
          <div>
            <label className="block text-sm font-semibold text-slate-800" htmlFor="sign-in-password">
              Password
            </label>
            <span className="relative mt-2 block">
              <LockKeyhole
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-400"
              />
              <Input
                id="sign-in-password"
                autoComplete="current-password"
                className="h-12 rounded-md pl-11 pr-12 text-[15px]"
                disabled={busy}
                maxLength={256}
                required
                type={passwordVisible ? 'text' : 'password'}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  verifyPassword.reset();
                }}
              />
              <button
                aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
                type="button"
                onClick={() => setPasswordVisible((visible) => !visible)}
              >
                {passwordVisible
                  ? <EyeOff className="size-[18px]" aria-hidden="true" />
                  : <Eye className="size-[18px]" aria-hidden="true" />}
              </button>
            </span>
          </div>
        )}

        {(requestOtp.error || verifyPassword.error) && (
          <AuthAlert>
            {authErrorMessage(requestOtp.error ?? verifyPassword.error, mode === 'otp' ? 'request' : 'password')}
          </AuthAlert>
        )}

        <button
          className="min-h-11 text-sm font-medium text-slate-600 hover:text-[var(--teal-700)] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          disabled={busy}
          type="button"
          onClick={() => selectMode(mode === 'otp' ? 'password' : 'otp')}
        >
          {mode === 'otp' ? 'Use Password Instead' : 'Use OTP Instead'}
        </button>

        <Button className="h-12 w-full rounded-md text-[15px] shadow-none" disabled={busy} type="submit">
          {busy ? (
            <><LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />Please wait…</>
          ) : mode === 'otp' ? 'Get OTP' : 'Sign in'}
        </Button>
      </form>

      <Dialog open={verificationOpen} onOpenChange={(open) => !open && closeVerification()}>
        <DialogContent
          className="max-w-[410px] rounded-lg"
          closeDisabled={verifyOtp.isPending}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader className="px-5 py-4 pr-14">
            <DialogTitle className="text-xl">Verify OTP</DialogTitle>
            <DialogDescription className="mt-2 leading-5">
              Enter the six-digit code sent to <strong className="font-semibold text-slate-800">{identity}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              verifyOtp.mutate({ identity_type: identityType, identity, code });
            }}
          >
            <DialogBody className="px-5 py-5">
              {developmentCode && (
                <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  Local test code: <strong>{developmentCode}</strong>
                </p>
              )}
              <OtpCodeInput
                autoFocus={!developmentCode}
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

              <div className="mt-4 space-y-1 text-sm">
                <button
                  className="flex min-h-8 items-center font-medium text-[var(--teal-700)] hover:underline disabled:opacity-50"
                  disabled={busy}
                  type="button"
                  onClick={resendCode}
                >
                  <RefreshCw className={`mr-2 size-4 ${requestOtp.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {requestOtp.isPending ? 'Sending…' : `Resend OTP via ${identityType === 'phone' ? 'phone' : 'email'}`}
                </button>
                <button
                  className="block min-h-8 font-medium text-[var(--teal-700)] hover:underline disabled:opacity-50"
                  disabled={busy}
                  type="button"
                  onClick={() => selectAlternative(identityType === 'phone' ? 'email' : 'phone')}
                >
                  Use {identityType === 'phone' ? 'Email' : 'Phone'} Instead
                </button>
                <button
                  className="block min-h-8 font-medium text-[var(--teal-700)] hover:underline disabled:opacity-50"
                  disabled={busy}
                  type="button"
                  onClick={() => selectAlternative(undefined, 'password')}
                >
                  Use Password Instead
                </button>
              </div>
            </DialogBody>

            <DialogFooter className="px-5 py-4">
              <Button
                className="h-12 w-full rounded-md"
                disabled={code.length !== 6 || verifyOtp.isPending}
                type="submit"
              >
                {verifyOtp.isPending ? (
                  <><LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />Signing in…</>
                ) : 'Submit OTP'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </LoginFrame>
  );
}

function IdentityTab({ active, disabled, icon, label, onClick }: {
  active: boolean;
  disabled: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={`flex h-11 items-center justify-center gap-2 border text-sm font-semibold transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] ${
        active
          ? 'border-[var(--teal-700)] bg-[var(--teal-700)] text-white'
          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      } first:rounded-l-md last:rounded-r-md`}
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      {icon}{label}
    </button>
  );
}

function IdentityField({ disabled, identityType, value, onChange }: {
  disabled: boolean;
  identityType: IdentityType;
  value: string;
  onChange: (value: string) => void;
}) {
  const email = identityType === 'email';
  return (
    <label className="block text-sm font-semibold text-slate-800">
      {email ? 'Email address' : 'Phone number'}
      <span className="relative mt-2 block">
        {email
          ? <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
          : <Phone className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />}
        <Input
          autoComplete={email ? 'email' : 'tel'}
          className="h-12 rounded-md pl-11 text-[15px]"
          disabled={disabled}
          inputMode={email ? 'email' : 'tel'}
          placeholder={email ? 'you@example.com' : '+880 1XXXXXXXXX'}
          required
          type={email ? 'email' : 'tel'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </span>
    </label>
  );
}

export function LoginLoadingState({ siteName }: { siteName: string }) {
  return (
    <LoginFrame siteName={siteName}>
      <div aria-live="polite" role="status">
        <LoaderCircle className="size-7 animate-spin text-[var(--teal-700)]" aria-hidden="true" />
        <h1 className="mt-5 text-xl font-semibold text-slate-950">Opening your destination</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Please wait while we finish signing you in.</p>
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
      <LockKeyhole className="size-7 text-red-700" aria-hidden="true" />
      <h1 className="mt-5 text-xl font-semibold text-slate-950">We couldn’t sign you in</h1>
      <div className="mt-3"><AuthAlert>{error}</AuthAlert></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Button className="rounded-md" type="button" onClick={onRetry}>Try again</Button>
        <Button className="rounded-md" type="button" variant="outline" onClick={onRestart}>Start again</Button>
      </div>
    </LoginFrame>
  );
}

function LoginFrame({ siteName, children }: { siteName: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      <section className="relative hidden min-h-screen bg-neutral-300 lg:block" aria-label={`${siteName} sign-in background`}>
        <div className="absolute bottom-10 left-10 flex items-center gap-3 text-slate-700">
          <span className="grid size-10 place-items-center rounded-md bg-slate-800 font-semibold text-white" aria-hidden="true">
            {siteInitial(siteName)}
          </span>
          <span className="text-sm font-semibold">{siteName}</span>
        </div>
      </section>

      <section className="flex min-h-screen items-start justify-center px-5 py-9 sm:px-10 sm:py-12 lg:items-center lg:px-12 lg:py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid size-10 place-items-center rounded-md bg-slate-800 font-semibold text-white" aria-hidden="true">
              {siteInitial(siteName)}
            </span>
            <span className="font-semibold text-slate-950">{siteName}</span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

function AuthAlert({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm leading-5 text-red-800" role="alert">
      {children}
    </p>
  );
}

function authErrorMessage(
  error: ApiError | null,
  action: 'request' | 'resend' | 'verify' | 'password',
): string {
  if (!error) return 'We couldn’t sign you in. Please try again.';
  if (error.status === 429) {
    return action === 'verify' || action === 'password'
      ? 'Too many attempts. Please wait before trying again.'
      : 'Please wait a moment before requesting another code.';
  }
  if (error.code === 'invalid_credentials') {
    if (action === 'verify') return 'That code is incorrect or has expired. Check the code and try again.';
    if (action === 'password') return 'The phone or email and password do not match.';
    return 'Use the phone number or email address connected to your account.';
  }
  if (error.code === 'request_timeout') return 'This is taking longer than expected. Please try again.';
  return action === 'verify'
    ? 'We couldn’t verify that code. Please try again.'
    : 'We couldn’t complete sign-in right now. Please try again.';
}

function siteInitial(siteName: string): string {
  return siteName.trim().charAt(0).toUpperCase() || 'A';
}
