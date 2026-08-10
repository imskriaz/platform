'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, LoaderCircle, Mail, ShieldCheck } from 'lucide-react';
import { Button } from '@alumnicommons/ui';
import { useApiInfo, useAuthSession, useExchangeSsoTicket, useIssueSsoTicket, useRequestOtp, useVerifyOtp } from '@alumnicommons/api-client';
import { useSiteHref } from '@/components/SitePathProvider';

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginTransition message="Preparing sign-in…" />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const siteHref = useSiteHref();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const returnTo = safeReturnTo(params.get('return_to'));
  const ssoTicket = params.get('sso_ticket');
  const info = useApiInfo();
  const session = useAuthSession({ enabled: Boolean(returnTo) && !ssoTicket });
  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();
  const issueSsoTicket = useIssueSsoTicket();
  const exchangeSsoTicket = useExchangeSsoTicket({
    onSuccess: () => {
      router.replace(siteHref(next));
      router.refresh();
    },
    onError: () => {
      const loginUrl = new URL(siteHref('/login'), window.location.origin);
      if (next !== '/') loginUrl.searchParams.set('next', next);
      window.location.replace(loginUrl.toString());
    },
  });
  const ssoStarted = useRef(false);

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [devCode, setDevCode] = useState<string | null>(null);

  useEffect(() => {
    if (!ssoTicket || ssoStarted.current) return;
    ssoStarted.current = true;
    exchangeSsoTicket.mutate({ ticket: ssoTicket });
  }, [exchangeSsoTicket, ssoTicket]);

  useEffect(() => {
    if (!returnTo || ssoTicket || !session.data?.authenticated || ssoStarted.current) return;
    ssoStarted.current = true;
    issueSsoTicket.mutate({ target_origin: new URL(returnTo).origin }, {
      onSuccess: ({ ticket }) => {
        const destination = new URL(returnTo);
        destination.searchParams.set('sso_ticket', ticket);
        window.location.replace(destination.toString());
      },
      onError: () => { ssoStarted.current = false; },
    });
  }, [issueSsoTicket, returnTo, session.data?.authenticated, ssoTicket]);

  const siteName = info.data?.site_name;
  const tenantName = info.data?.tenant_name;

  const sendCode = (event: React.FormEvent) => {
    event.preventDefault();
    requestOtp.mutate(email, {
      onSuccess: (data) => {
        setDevCode(data.dev_code ?? null);
        setStep('code');
      },
    });
  };

  const signIn = (event: React.FormEvent) => {
    event.preventDefault();
    verifyOtp.mutate(
      { email, code },
      {
        onSuccess: () => {
          if (!returnTo) {
            router.replace(siteHref(next));
            router.refresh();
          }
        },
      },
    );
  };

  const error = requestOtp.error?.message ?? verifyOtp.error?.message ?? issueSsoTicket.error?.message ?? exchangeSsoTicket.error?.message;

  if (ssoTicket) {
    return <LoginTransition message={exchangeSsoTicket.error ? 'Restarting sign-in…' : 'Completing sign-in…'} />;
  }
  if (returnTo && (session.isLoading || session.data?.authenticated) && !issueSsoTicket.error) {
    return <LoginTransition message="Completing sign-in…" />;
  }

  return (
    <div className="grid min-h-screen place-items-center bg-slate-100 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-700">
          <ShieldCheck size={22} />
        </span>
        <h1 className="mt-4 text-center text-lg font-bold text-slate-950">Sign in</h1>
        <p className="mt-1.5 text-center text-sm leading-6 text-slate-500">
          {siteName ? `${siteName}${tenantName ? ` — ${tenantName}` : ''}` : 'Passwordless sign-in with a one-time email code.'}
        </p>

        {step === 'email' ? (
          <form onSubmit={sendCode} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Email address</span>
              <div className="relative">
                <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                />
              </div>
            </label>
            <Button type="submit" className="w-full" disabled={requestOtp.isPending}>
              {requestOtp.isPending ? 'Sending code…' : 'Send sign-in code'}
            </Button>
          </form>
        ) : (
          <form onSubmit={signIn} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                One-time code sent to <span className="text-slate-900">{email}</span>
              </span>
              <div className="relative">
                <KeyRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  placeholder="6-digit code"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-center text-sm tracking-[0.35em] text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                />
              </div>
            </label>
            {devCode && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-800">
                Local dev — no email provider configured. Code: <span className="font-mono font-bold">{devCode}</span>
              </p>
            )}
            <Button type="submit" className="w-full" disabled={verifyOtp.isPending}>
              {verifyOtp.isPending ? 'Signing in…' : 'Sign in'}
            </Button>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setCode('');
                setDevCode(null);
                requestOtp.reset();
                verifyOtp.reset();
              }}
              className="w-full text-center text-xs font-semibold text-slate-500 transition hover:text-teal-700"
            >
              Use a different email
            </button>
          </form>
        )}

        {error && (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-center text-xs text-rose-700">{error}</p>
        )}
      </div>
    </div>
  );
}

function LoginTransition({ message }: { message: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-100 p-6">
      <div className="flex items-center gap-3 text-sm font-medium text-slate-600" role="status" aria-live="polite">
        <LoaderCircle className="animate-spin text-teal-700" size={20} aria-hidden="true" />
        <span>{message}</span>
      </div>
    </div>
  );
}

function safeNext(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/';
}

function safeReturnTo(value: string | null): string | null {
  if (!value) return null;
  try {
    const target = new URL(value);
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return null;
    return target.toString();
  } catch {
    return null;
  }
}
