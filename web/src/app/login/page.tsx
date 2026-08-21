'use client';

import {
  ApiError,
  useAuthorizeBrowserAuth,
  useAuthSession,
  useExchangeBrowserAuth,
  useApiInfo,
  useStartBrowserAuth,
} from '@alumnicommons/api-client';
import { useEffect, useRef, useState } from 'react';
import {
  LoginErrorState,
  LoginLoadingState,
  OtpLogin,
} from '@/components/auth/LoginExperience';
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
    return <LoginLoadingState siteName={siteName} />;
  }

  return (
    <LoginErrorState
      siteName={siteName}
      error={flowError}
      onRetry={retryFlow}
      onRestart={() => window.location.replace(siteHref('/login'))}
    />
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
