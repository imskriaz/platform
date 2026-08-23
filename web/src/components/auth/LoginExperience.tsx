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
import { useSiteTheme } from '@/themes/useSiteTheme';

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
      <h1 className="mb-3 text-[22px] font-semibold tracking-tight text-[var(--text-primary)]">Sign in</h1>

      <div className="mb-4 text-[13px] leading-[1.4] text-[var(--text-secondary)]">
        <p className="font-semibold">Important Instructions:</p>
        <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
          <li>Use the phone number or email address connected to your account.</li>
          <li>If you have multiple identities, try another one you may have used.</li>
          <li>Switch between phone and email with the tabs below.</li>
          <li>Use the password option if you remember your password.</li>
        </ul>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-2)] p-1" aria-label="Sign-in identity">
        <IdentityTab
          active={identityType === 'phone'}
          disabled={busy}
          label="Phone"
          onClick={() => selectIdentityType('phone')}
        />
        <IdentityTab
          active={identityType === 'email'}
          disabled={busy}
          label="Email"
          onClick={() => selectIdentityType('email')}
        />
      </div>

      <form
        className="mt-3"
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
          <div className="mt-3">
            <label className="block" htmlFor="sign-in-password">
              <span className="sr-only">Password</span>
            </label>
            <span className="relative mt-2 block">
              <LockKeyhole
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-[var(--text-muted)]"
              />
              <Input
                id="sign-in-password"
                autoComplete="current-password"
                className="h-10 rounded-md border-[var(--border-strong)] bg-[var(--surface)] pl-11 pr-12 text-[15px] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--teal-600)]"
                disabled={busy}
                maxLength={256}
                placeholder="Enter your password"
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
                className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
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
          <div className="mt-3">
            <AuthAlert>
              {authErrorMessage(requestOtp.error ?? verifyPassword.error, mode === 'otp' ? 'request' : 'password')}
            </AuthAlert>
          </div>
        )}

        <button
          className="mt-2 min-h-0 py-0 text-sm font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          disabled={busy}
          type="button"
          onClick={() => selectMode(mode === 'otp' ? 'password' : 'otp')}
        >
          {mode === 'otp' ? 'Use Password Instead' : 'Use OTP Instead'}
        </button>

        <Button className="mt-2 !h-11 w-full rounded-md bg-[var(--accent)] text-[15px] font-semibold shadow-none hover:bg-[var(--accent-hover)]" disabled={busy} type="submit">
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

function IdentityTab({ active, disabled, label, onClick }: {
  active: boolean;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={`flex h-10 items-center justify-center gap-2 rounded-md text-sm font-semibold transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] ${
        active
          ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm ring-1 ring-[var(--border)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]'
      }`}
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      {label}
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
    <label className="block">
      <span className="sr-only">{email ? 'Email address' : 'Phone number'}</span>
      <span className="relative block">
        {email
          ? <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
          : <Phone className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />}
        <Input
          autoComplete={email ? 'email' : 'tel'}
          className="h-10 rounded-md border-[var(--border-strong)] bg-[var(--surface)] pl-11 text-[15px] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--teal-600)]"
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
  const theme = useSiteTheme();
  return (
    <theme.Root>
      <theme.Auth siteName={siteName}>{children}</theme.Auth>
    </theme.Root>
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
