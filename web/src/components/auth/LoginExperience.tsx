'use client';

import {
  ApiError,
  useAuthMethods,
  useApiInfo,
  useRequestOtp,
  useVerifyOtp,
  useVerifyPassword,
} from '@platform/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from '@platform/ui';
import IntlTelInput from '@intl-tel-input/react';
import {
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { OtpCodeInput } from './OtpCodeInput';
import { useSiteThemeState } from '@/themes/useSiteTheme';
import { siteDesignSystemStyle } from '@/lib/siteDesignSystem';
import { siteApplicationURL } from '@/lib/siteApplicationURL';

type IdentityType = 'phone' | 'email';
type SignInMode = 'otp' | 'password';
type SignInModePreferences = Record<IdentityType, SignInMode | null>;

export function OtpLogin({ siteName, onSignedIn }: { siteName: string; onSignedIn: () => void }) {
  const [selectedIdentityType, setSelectedIdentityType] = useState<IdentityType | null>(
    process.env.NODE_ENV === 'development' ? 'email' : null,
  );
  const [identities, setIdentities] = useState<Record<IdentityType, string>>({
    phone: '',
    // Keep local development friction-free without ever shipping a fixture
    // identity into production builds.
    email: process.env.NODE_ENV === 'development' ? 'admin@domain.com' : '',
  });
  const [modePreferences, setModePreferences] = useState<SignInModePreferences>({ phone: null, email: null });
  const [passwords, setPasswords] = useState<Record<IdentityType, string>>({ phone: '', email: '' });
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [phoneValid, setPhoneValid] = useState(false);
  const [identityValidationError, setIdentityValidationError] = useState('');
  const [code, setCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [verificationOpen, setVerificationOpen] = useState(false);

  const authMethods = useAuthMethods({ retry: false });
  const passwordAvailable = authMethods.data?.password ?? true;
  const otpAvailability = authMethods.data?.otp ?? { email: false, phone: false };
  const identityType = selectedIdentityType ?? preferredCodeIdentity(otpAvailability);
  const identity = identities[identityType];
  const password = passwords[identityType];
  const otpAvailable = otpAvailability[identityType];
  const mode = resolveSignInMode(modePreferences[identityType], otpAvailable, passwordAvailable);
  const currentMethodAvailable = mode !== null;

  const requestOtp = useRequestOtp({
    onSuccess: (result) => {
      setIdentities((current) => ({ ...current, [result.identity_type]: result.identity }));
      setCode(result.dev_code ?? '');
      setSecondsRemaining(Math.max(0, Math.floor(result.expires_in)));
      setExpiresAt(Date.now() + result.expires_in * 1_000);
      setVerificationOpen(true);
    },
  });
  const verifyOtp = useVerifyOtp({ onSuccess: onSignedIn });
  const verifyPassword = useVerifyPassword({ onSuccess: onSignedIn });
  const busy = requestOtp.isPending || verifyOtp.isPending || verifyPassword.isPending;
  const signInError = (verificationOpen ? null : requestOtp.error) ?? verifyPassword.error;
  const signInErrorMessage = signInError
    ? authErrorMessage(signInError, mode === 'otp' ? 'request' : 'password', passwordAvailable)
    : '';
  const identityErrorMessageId = identityValidationError
    ? 'identity-validation-error'
    : signInError
      ? 'sign-in-error'
      : undefined;
  const canSubmit = currentMethodAvailable
    && identity.trim().length > 0
    && (mode !== 'password' || password.length > 0);

  useEffect(() => {
    if (!expiresAt || !verificationOpen) return;
    const expiryTime = expiresAt;

    function updateRemainingTime() {
      setSecondsRemaining(Math.max(0, Math.ceil((expiryTime - Date.now()) / 1_000)));
    }

    const timer = window.setInterval(updateRemainingTime, 1_000);
    return () => window.clearInterval(timer);
  }, [expiresAt, verificationOpen]);

  function resetErrors() {
    requestOtp.reset();
    verifyOtp.reset();
    verifyPassword.reset();
  }

  function selectIdentityType(nextType: IdentityType) {
    if (busy || nextType === identityType || (authMethods.data && !isIdentityAvailable(nextType, authMethods.data))) return;
    setSelectedIdentityType(nextType);
    setPasswordVisible(false);
    setIdentityValidationError('');
    resetErrors();
  }

  function selectMode(nextMode: SignInMode) {
    if (busy || (nextMode === 'otp' && !otpAvailable) || (nextMode === 'password' && !passwordAvailable)) return;
    setModePreferences((current) => ({ ...current, [identityType]: nextMode }));
    setPasswordVisible(false);
    setIdentityValidationError('');
    resetErrors();
  }

  function closeVerification() {
    if (requestOtp.isPending || verifyOtp.isPending) return;
    setVerificationOpen(false);
    setCode('');
    setExpiresAt(null);
    setSecondsRemaining(0);
    resetErrors();
  }

  function resendCode() {
    if (requestOtp.isPending) return;
    // Keep the current challenge usable until the replacement succeeds. A
    // timeout or provider rejection must not destroy a still-valid code.
    verifyOtp.reset();
    requestOtp.mutate({ identity_type: identityType, identity });
  }

  function selectAlternative(nextType?: IdentityType, nextMode: SignInMode = 'otp') {
    closeVerification();
    if (nextType) setSelectedIdentityType(nextType);
    const selectedType = nextType ?? identityType;
    setModePreferences((current) => ({ ...current, [selectedType]: nextMode }));
  }

  return (
    <LoginFrame siteName={siteName}>
      {authMethods.isError && (
        <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm leading-5 text-amber-950" role="status" aria-live="polite">
          Code sign-in is unavailable right now. You can still use your password.
        </p>
      )}

      <div className="grid grid-cols-2 gap-1 rounded-[var(--site-control-radius)] border border-[var(--site-border)] bg-[var(--site-background)] p-1" aria-label="Sign-in identity">
        <IdentityTab
          active={identityType === 'phone'}
          disabled={busy || Boolean(authMethods.data && !isIdentityAvailable('phone', authMethods.data))}
          label="Phone"
          onClick={() => selectIdentityType('phone')}
        />
        <IdentityTab
          active={identityType === 'email'}
          disabled={busy || Boolean(authMethods.data && !isIdentityAvailable('email', authMethods.data))}
          label="Email"
          onClick={() => selectIdentityType('email')}
        />
      </div>

      <form
        className="mt-3"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (!mode) return;
          if (identityType === 'phone' && !phoneValid) {
            setIdentityValidationError('Enter a valid mobile number.');
            return;
          }
          setIdentityValidationError('');
          if (mode === 'otp') {
            requestOtp.mutate({ identity_type: identityType, identity });
          } else {
            verifyPassword.mutate({ identity_type: identityType, identity, password });
          }
        }}
      >
        <IdentityField
          disabled={busy}
          errorMessageId={identityErrorMessageId}
          identityType={identityType}
          invalid={Boolean(identityValidationError || signInError)}
          value={identity}
          onChange={(value) => {
            setIdentities((current) => ({ ...current, [identityType]: value }));
            setIdentityValidationError('');
            resetErrors();
          }}
          onPhoneValidityChange={(valid) => {
            setPhoneValid(valid);
            if (valid) setIdentityValidationError('');
          }}
        />

        {identityValidationError && (
          <p className="mt-1.5 text-sm text-red-700" id="identity-validation-error" role="alert">
            {identityValidationError}
          </p>
        )}

        {mode === 'password' && (
          <div className="mt-3">
            <label className="sr-only" htmlFor="sign-in-password">Password</label>
            <span className="relative block">
              <LockKeyhole
                aria-hidden="true"
                className="pointer-events-none absolute start-[var(--site-input-padding)] top-1/2 size-[var(--site-icon-size)] -translate-y-1/2 text-[var(--text-muted)]"
              />
              <Input
                id="sign-in-password"
                aria-describedby={verifyPassword.error ? 'sign-in-error' : undefined}
                aria-invalid={Boolean(verifyPassword.error)}
                autoComplete="current-password"
                className="login-icon-field login-password-field h-11 rounded-md border-[var(--border-strong)] bg-[var(--surface)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--teal-600)]"
                disabled={busy}
                maxLength={256}
                placeholder="Enter your password"
                required
                type={passwordVisible ? 'text' : 'password'}
                value={password}
                onChange={(event) => {
                  setPasswords((current) => ({ ...current, [identityType]: event.target.value }));
                  verifyPassword.reset();
                }}
              />
              <button
                aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                className="absolute end-0 top-1/2 grid size-[var(--site-control-height)] min-h-11 min-w-11 -translate-y-1/2 place-items-center rounded-[var(--site-control-radius)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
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

        {signInError && (
          <div className="mt-3">
            <AuthAlert id="sign-in-error">{signInErrorMessage}</AuthAlert>
          </div>
        )}

        {mode === 'otp' && passwordAvailable && (
          <MethodSwitch disabled={busy} onClick={() => selectMode('password')}>Use password instead</MethodSwitch>
        )}
        {mode === 'password' && otpAvailable && (
          <MethodSwitch disabled={busy} onClick={() => selectMode('otp')}>Use a one-time code instead</MethodSwitch>
        )}

        <Button className="mt-2 !h-11 w-full rounded-md bg-[var(--accent-strong)] text-[15px] font-semibold shadow-none hover:bg-[var(--accent-strong)]" disabled={busy || !canSubmit} type="submit">
          {busy ? (
            <><LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />Please wait…</>
          ) : mode === 'otp' ? (identityType === 'phone' ? 'Text me a code' : 'Email me a code') : 'Sign in'}
        </Button>

        {!currentMethodAvailable && (
          <p className="mt-3 text-sm leading-5 text-[var(--text-secondary)]" role="status">Sign-in is unavailable right now. Please try again later.</p>
        )}
      </form>

      <Dialog open={verificationOpen} onOpenChange={(open) => !open && closeVerification()}>
        <DialogContent
          className="max-w-[420px] overflow-hidden rounded-xl border-[var(--border-strong)] shadow-xl"
          closeDisabled={requestOtp.isPending || verifyOtp.isPending}
          onOpenAutoFocus={(event) => {
            if (!code) event.preventDefault();
          }}
        >
          <DialogHeader className="px-5 py-4 pr-14 sm:px-6">
            <DialogTitle className="text-lg font-semibold">Enter your code</DialogTitle>
            <DialogDescription className="mt-1.5 leading-5">
              We sent a six-digit code {identityType === 'phone' ? 'by text message' : 'by email'} to <strong className="font-semibold text-slate-800">{identity}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              if (secondsRemaining === 0) return;
              verifyOtp.mutate({ identity_type: identityType, identity, code });
            }}
          >
            <DialogBody className="px-5 py-4 sm:px-6">
              <OtpCodeInput
                autoFocus={!code}
                disabled={busy}
                errorMessageId={verifyOtp.error ? 'verification-code-error' : undefined}
                value={code}
                onChange={(value) => {
                  setCode(value);
                  verifyOtp.reset();
                }}
              />

              {verifyOtp.error && (
                <div className="mt-3">
                  <AuthAlert id="verification-code-error">{authErrorMessage(verifyOtp.error, 'verify', passwordAvailable)}</AuthAlert>
                </div>
              )}
              {requestOtp.error && (
                <div className="mt-3">
                  <AuthAlert>{authErrorMessage(requestOtp.error, 'resend', passwordAvailable)}</AuthAlert>
                </div>
              )}

              <div className="mt-2 flex min-h-9 items-center justify-between gap-3 text-sm">
                {expiresAt && (
                  <p className="text-[var(--text-secondary)]" aria-live="polite">
                    {secondsRemaining > 0 ? `Expires in ${formatDuration(secondsRemaining)}` : 'Code expired'}
                  </p>
                )}
                <button
                  className="ml-auto inline-flex min-h-9 items-center font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline disabled:opacity-50"
                  disabled={busy}
                  type="button"
                  onClick={resendCode}
                >
                  <RefreshCw className={`mr-2 size-4 ${requestOtp.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {requestOtp.isPending ? 'Sending…' : 'Resend code'}
                </button>
              </div>

              <Button
                className="mt-3 h-11 w-full rounded-md bg-[var(--accent-strong)] font-semibold shadow-none hover:bg-[var(--accent-strong)]"
                disabled={code.length !== 6 || busy || secondsRemaining === 0}
                type="submit"
              >
                {verifyOtp.isPending ? (
                  <><LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />Signing in…</>
                ) : 'Verify code'}
              </Button>

              {(otpAvailability[identityType === 'phone' ? 'email' : 'phone'] || passwordAvailable) && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[var(--border)] pt-3 text-sm">
                  {otpAvailability[identityType === 'phone' ? 'email' : 'phone'] && (
                    <button
                      className="min-h-9 font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline disabled:opacity-50"
                      disabled={busy}
                      type="button"
                      onClick={() => selectAlternative(identityType === 'phone' ? 'email' : 'phone')}
                    >
                      Use {identityType === 'phone' ? 'email' : 'phone'} instead
                    </button>
                  )}
                  {passwordAvailable && (
                    <button
                      className="min-h-9 font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline disabled:opacity-50"
                      disabled={busy}
                      type="button"
                      onClick={() => selectAlternative(undefined, 'password')}
                    >
                      Use password instead
                    </button>
                  )}
                </div>
              )}
            </DialogBody>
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
      className={`flex min-h-11 items-center justify-center gap-2 rounded-[var(--site-control-radius)] border px-3 text-sm font-semibold transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] ${
        active
          ? 'border-[var(--site-primary)] bg-[var(--site-surface)] text-[var(--site-text)] shadow-sm'
          : 'border-transparent text-[var(--site-muted-text)] hover:border-[var(--site-border)] hover:bg-[var(--site-surface)] hover:text-[var(--site-text)]'
      }`}
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function IdentityField({ disabled, errorMessageId, identityType, invalid, value, onChange, onPhoneValidityChange }: {
  disabled: boolean;
  errorMessageId?: string;
  identityType: IdentityType;
  invalid: boolean;
  value: string;
  onChange: (value: string) => void;
  onPhoneValidityChange: (valid: boolean) => void;
}) {
  const email = identityType === 'email';
  const label = email ? 'Email address' : 'Mobile number';
  return (
    <div>
      <label className="sr-only" htmlFor="sign-in-identity">{label}</label>
      {email ? (
        <span className="relative block">
          <Mail className="pointer-events-none absolute start-[var(--site-input-padding)] top-1/2 size-[var(--site-icon-size)] -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
          <Input
            id="sign-in-identity"
            aria-describedby={errorMessageId}
            aria-invalid={invalid}
            autoComplete="email"
            className="login-icon-field h-11 rounded-md border-[var(--border-strong)] bg-[var(--surface)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--teal-600)]"
            disabled={disabled}
            inputMode="email"
            placeholder="you@example.com"
            required
            type="email"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
      ) : (
        <div className="login-phone-field">
          <IntlTelInput
            allowDropdown
            allowedNumberTypes={['MOBILE']}
            countrySearch
            disabled={disabled}
            initialCountry="bd"
            loadUtils={() => import('intl-tel-input/utils')}
            nationalMode
            placeholderNumberType="MOBILE"
            separateDialCode={false}
            strictMode
            value={value}
            inputProps={{
              id: 'sign-in-identity',
              'aria-describedby': errorMessageId,
              'aria-invalid': invalid,
              autoComplete: 'tel',
              className: 'h-11 w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--teal-600)] focus:outline-none focus:ring-2 focus:ring-[var(--teal-600)]/20',
              inputMode: 'tel',
              name: 'mobile',
              required: true,
            }}
            onChangeNumber={onChange}
            onChangeValidity={onPhoneValidityChange}
          />
        </div>
      )}
    </div>
  );
}

function MethodSwitch({ disabled, onClick, children }: {
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className="flex min-h-11 items-center text-sm font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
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
  const { theme } = useSiteThemeState();
  const site = useApiInfo();
  return (
    <div style={siteDesignSystemStyle(site.data?.design_system)}>
      <theme.Root surface="public">
        <theme.Auth siteName={siteName} siteIconUrl={site.data?.design_system?.logo_asset_id ? siteApplicationURL(site.data.url, `/api/v1/assets/${site.data.design_system.logo_asset_id}/content`) : site.data?.site_icon_url ?? undefined}>{children}</theme.Auth>
      </theme.Root>
    </div>
  );
}

function AuthAlert({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm leading-5 text-red-800" id={id} role="alert">
      {children}
    </p>
  );
}

function resolveSignInMode(
  preference: SignInMode | null,
  otpAvailable: boolean,
  passwordAvailable: boolean,
): SignInMode | null {
  if (preference === 'otp' && otpAvailable) return 'otp';
  if (preference === 'password' && passwordAvailable) return 'password';
  if (otpAvailable) return 'otp';
  if (passwordAvailable) return 'password';
  return null;
}

function preferredCodeIdentity(availability: Record<IdentityType, boolean>): IdentityType {
  if (availability.phone) return 'phone';
  if (availability.email) return 'email';
  return 'phone';
}

function isIdentityAvailable(
  identityType: IdentityType,
  methods: { password: boolean; otp: Record<IdentityType, boolean> },
): boolean {
  return methods.password || methods.otp[identityType];
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function authErrorMessage(
  error: ApiError | null,
  action: 'request' | 'resend' | 'verify' | 'password',
  passwordAvailable: boolean,
): string {
  if (!error) return 'We couldn’t sign you in. Please try again.';
  if (error.status === 429) {
    if (error.code === 'otp_request_limited') {
      return 'Too many codes were requested. Please try again later.';
    }
    return action === 'verify' || action === 'password'
      ? 'Too many attempts. Please wait before trying again.'
      : 'Please wait a moment before requesting another code.';
  }
  if (error.code === 'invalid_credentials') {
    if (action === 'verify') return 'That code is incorrect or has expired. Check the code and try again.';
    if (action === 'password') return 'The phone or email and password do not match.';
    return 'Use the phone number or email address connected to your account.';
  }
  if (error.code === 'authentication_unavailable') {
    return passwordAvailable
      ? 'We can’t send a sign-in code right now. Use your password instead, or contact the Site administrator.'
      : 'We can’t send a sign-in code right now. Try again shortly or contact the Site administrator.';
  }
  if (error.code === 'request_timeout') return 'This is taking longer than expected. Please try again.';
  if (error.code === 'network_unavailable') return 'You appear to be offline. Check your connection and try again.';
  if (error.code === 'invalid_request') return 'Check your sign-in details and try again.';
  return action === 'verify'
    ? 'We couldn’t verify that code. Please try again.'
    : 'We couldn’t complete sign-in right now. Please try again.';
}
