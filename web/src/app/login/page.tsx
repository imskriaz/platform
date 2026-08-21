'use client';

import {
  ApiError,
  useAuthorizeBrowserAuth,
  useAuthSession,
  useExchangeBrowserAuth,
  useApiInfo,
  useRequestOtp,
  useStartBrowserAuth,
  useVerifyOtp,
} from '@alumnicommons/api-client';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@alumnicommons/ui';
import { useEffect, useRef, useState } from 'react';
import { useSiteHref } from '@/components/SitePathProvider';
import { trustedBrowserHandoffURL } from '@/lib/siteApplicationURL';
import { safeLocalPath } from '@/lib/safeLocalPath';

type LoginFlow =
  | { kind: 'direct'; returnPath: string }
  | { kind: 'start'; sourceURL: string; returnPath: string }
  | {
      kind: 'authorize';
      targetURL: string;
      state: string;
      codeChallenge: string;
      returnPath: string;
    }
  | { kind: 'exchange'; code: string; state: string; returnPath: string };

export default function LoginPage() {
  const siteHref = useSiteHref();
	const site = useApiInfo();
	const siteName = site.data?.site_name || 'this Site';
  const flow = useRef<LoginFlow | undefined>(undefined);
  const actionStarted = useRef(false);
  const [ready, setReady] = useState(false);
  const [showOtp, setShowOtp] = useState(false);
  const [flowError, setFlowError] = useState('');

  const session = useAuthSession({
    enabled: ready && flow.current?.kind === 'direct',
    retry: false,
  });
  const start = useStartBrowserAuth({
    onSuccess: (result) => {
      const current = flow.current;
      if (current?.kind !== 'start') return;
      if (result.authenticated) {
        window.location.replace(siteHref(current.returnPath));
        return;
      }
      if (!result.authorization_url) {
        setFlowError('We could not continue sign-in. Please start again.');
        return;
      }
      const destination = trustedBrowserHandoffURL(
        result.authorization_url,
        current.sourceURL,
        'authorize',
      );
      if (!destination) {
        setFlowError('We could not continue sign-in. Please start again.');
        return;
      }
      window.location.replace(destination);
    },
    onError: (error) => setFlowError(authErrorMessage(error)),
  });
  const authorize = useAuthorizeBrowserAuth({
    onSuccess: (result) => {
      const current = flow.current;
      if (current?.kind !== 'authorize') return;
      const destination = trustedBrowserHandoffURL(
        result.redirect_url,
        current.targetURL,
        'exchange',
      );
      if (!destination) {
        setFlowError('We could not continue sign-in. Please start again.');
        return;
      }
      window.location.replace(destination);
    },
    onError: (error) => {
      if (error.status === 401 || error.code === 'authentication_required') {
        setFlowError('');
        setShowOtp(true);
        return;
      }
      setFlowError(authErrorMessage(error));
    },
  });
  const exchange = useExchangeBrowserAuth({
    onSuccess: (result) => {
      window.location.replace(siteHref(safeLocalPath(result.return_path)));
    },
    onError: (error) => setFlowError(authErrorMessage(error)),
  });

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const returnPath = safeLocalPath(query.get('next'));
    const handoff = query.get('handoff');
    let parsed: LoginFlow;

    if (handoff === 'authorize') {
      parsed = {
        kind: 'authorize',
        targetURL: query.get('target_url') ?? '',
        state: query.get('state') ?? '',
        codeChallenge: query.get('code_challenge') ?? '',
        returnPath,
      };
    } else if (handoff === 'exchange') {
      parsed = {
        kind: 'exchange',
        code: query.get('code') ?? '',
        state: query.get('state') ?? '',
        returnPath,
      };
    } else if (query.get('source_url')) {
      parsed = {
        kind: 'start',
        sourceURL: query.get('source_url') ?? '',
        returnPath,
      };
    } else {
      parsed = { kind: 'direct', returnPath };
    }

    flow.current = parsed;
    const cleanQuery = returnPath === '/' ? '' : `?next=${encodeURIComponent(returnPath)}`;
    window.history.replaceState(window.history.state, '', siteHref(`/login${cleanQuery}`));
    setReady(true);
  }, [siteHref]);

  useEffect(() => {
    if (!ready || actionStarted.current) return;
    const current = flow.current;
    if (!current) return;

    if (current.kind === 'exchange') {
      actionStarted.current = true;
      exchange.mutate({ code: current.code, state: current.state });
      return;
    }
    if (current.kind === 'authorize') {
      actionStarted.current = true;
      authorize.mutate({
        target_url: current.targetURL,
        state: current.state,
        code_challenge: current.codeChallenge,
      });
      return;
    }
    if (current.kind === 'start') {
      actionStarted.current = true;
      start.mutate({ source_url: current.sourceURL, return_path: current.returnPath });
      return;
    }
    if (session.isLoading) return;
    actionStarted.current = true;
    if (session.data?.authenticated) {
      window.location.replace(siteHref(current.returnPath));
      return;
    }
    setShowOtp(true);
  }, [authorize, exchange, ready, session.data?.authenticated, session.isLoading, siteHref, start]);

  function retryFlow() {
    const current = flow.current;
    setFlowError('');
    if (current?.kind === 'start') {
      start.reset();
      start.mutate({ source_url: current.sourceURL, return_path: current.returnPath });
    } else if (current?.kind === 'authorize') {
      authorize.reset();
      authorize.mutate({
        target_url: current.targetURL,
        state: current.state,
        code_challenge: current.codeChallenge,
      });
    } else if (current?.kind === 'exchange') {
      exchange.reset();
      exchange.mutate({ code: current.code, state: current.state });
    }
  }

  if (showOtp) {
    return (
      <OtpLogin
        siteName={siteName}
        onSignedIn={() => {
          const current = flow.current;
          if (current?.kind === 'authorize') {
            setShowOtp(false);
            authorize.mutate({
              target_url: current.targetURL,
              state: current.state,
              code_challenge: current.codeChallenge,
            });
            return;
          }
          window.location.replace(siteHref(current?.returnPath ?? '/'));
        }}
      />
    );
  }

  if (!flowError) {
    return (
      <main aria-busy="true" className="grid min-h-screen place-items-center bg-slate-50 px-6">
        <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm" role="status">
          <div className="mx-auto size-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" aria-hidden="true" />
          <h1 className="mt-5 text-lg font-semibold text-slate-950">Opening your destination</h1>
          <p className="mt-2 text-sm text-slate-600">Please wait while we finish signing you in.</p>
        </div>
      </main>
    );
  }

  return (
    <AuthStatusCard
      siteName={siteName}
      error={flowError}
      onRetry={retryFlow}
      onRestart={() => window.location.replace(siteHref('/login'))}
    />
  );
}

function OtpLogin({ siteName, onSignedIn }: { siteName: string; onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const requestOtp = useRequestOtp({
    onSuccess: (result) => {
      setEmail(result.email);
      setDevelopmentCode(result.dev_code ?? '');
      setCode(result.dev_code ?? '');
      setStep('code');
    },
  });
  const verifyOtp = useVerifyOtp({ onSuccess: onSignedIn });

  function useAnotherEmail() {
    setStep('email');
    setCode('');
    setDevelopmentCode('');
    requestOtp.reset();
    verifyOtp.reset();
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl">
        <CardHeader>
          <CardTitle>Sign in to {siteName}</CardTitle>
          <CardDescription>Use the email address connected to your account.</CardDescription>
        </CardHeader>
        <CardContent>
          {step === 'email' ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                requestOtp.mutate(email);
              }}
            >
              <label className="block text-sm font-semibold text-slate-700">
                Email
                <Input
                  autoComplete="email"
                  autoFocus
                  className="mt-2"
                  disabled={requestOtp.isPending}
                  inputMode="email"
                  required
                  type="text"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    requestOtp.reset();
                  }}
                />
              </label>
              {requestOtp.error && (
                <p className="text-sm text-red-700" role="alert">
                  {authErrorMessage(requestOtp.error)}
                </p>
              )}
              <Button className="w-full" disabled={requestOtp.isPending} type="submit">
                {requestOtp.isPending ? 'Sending…' : 'Send sign-in code'}
              </Button>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                verifyOtp.mutate({ email, code });
              }}
            >
              <p className="text-sm text-slate-600">
                Enter the code sent to <strong>{email}</strong>.
              </p>
              {developmentCode && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  Test code: <strong>{developmentCode}</strong>
                </p>
              )}
              <label className="block text-sm font-semibold text-slate-700">
                Six-digit code
                <Input
                  autoComplete="one-time-code"
                  autoFocus
                  className="mt-2"
                  disabled={verifyOtp.isPending}
                  inputMode="numeric"
                  maxLength={6}
                  minLength={6}
                  pattern="[0-9]{6}"
                  required
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                    verifyOtp.reset();
                  }}
                />
              </label>
              {verifyOtp.error && (
                <p className="text-sm text-red-700" role="alert">
                  {authErrorMessage(verifyOtp.error)}
                </p>
              )}
              <Button className="w-full" disabled={verifyOtp.isPending} type="submit">
                {verifyOtp.isPending ? 'Signing in…' : 'Sign in'}
              </Button>
              <Button
                className="w-full"
                disabled={verifyOtp.isPending}
                type="button"
                variant="outline"
                onClick={useAnotherEmail}
              >
                Use another email
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function AuthStatusCard({
  siteName,
  error,
  onRetry,
  onRestart,
}: {
  siteName: string;
  error: string;
  onRetry?: () => void;
  onRestart?: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl">
        <CardHeader>
          <CardTitle>Sign in to {siteName}</CardTitle>
          <CardDescription>We could not complete sign-in.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-red-700" role="alert">
            {error}
          </p>
          {onRetry && (
            <Button className="w-full" type="button" onClick={onRetry}>
              Try again
            </Button>
          )}
          {onRestart && (
            <Button className="w-full" type="button" variant="outline" onClick={onRestart}>
              Start again
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function authErrorMessage(error: ApiError): string {
  if (error.status === 429) return 'Please wait a moment, then try again.';
  if (error.status === 403) return 'Your account does not have access to this Site.';
  if (error.code === 'invalid_credentials' || error.code === 'invalid_browser_flow') {
    return 'That sign-in has expired. Please start again.';
  }
  if (error.code === 'request_timeout') return 'Sign-in is taking too long. Please try again.';
  return 'Sign-in is temporarily unavailable. Please try again.';
}
