'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  useExchangeBrowserAuth,
  type BrowserAuthExchangeInput,
} from '@alumnicommons/api-client';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@alumnicommons/ui';
import { useSiteHref } from '@/components/SitePathProvider';
import { safeLocalPath } from '@/lib/safeLocalPath';

export default function AuthCallbackPage() {
  const siteHref = useSiteHref();
  const attempted = useRef(false);
  const exchangeInput = useRef<BrowserAuthExchangeInput | undefined>(undefined);
  const [callbackError, setCallbackError] = useState('');
  const exchange = useExchangeBrowserAuth({
    onSuccess: (result) => {
      window.location.replace(siteHref(safeLocalPath(result.return_path)));
    },
  });
  const mutate = exchange.mutate;

  useEffect(() => {
    if (attempted.current) {
      return;
    }
    attempted.current = true;

    const searchParams = new URLSearchParams(window.location.search);
    const input = {
      code: searchParams.get('code') ?? '',
      state: searchParams.get('state') ?? '',
    };
    window.history.replaceState(window.history.state, '', siteHref('/auth/callback'));

    if (!input.code || !input.state) {
      setCallbackError('This sign-in link is incomplete or expired. Start sign-in again.');
      return;
    }
    exchangeInput.current = input;
    mutate(input);
  }, [mutate, siteHref]);

  const error = callbackError || exchange.error?.message;

  function retryExchange() {
    const input = exchangeInput.current;
    if (!input) {
      return;
    }
    exchange.reset();
    mutate(input);
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl">
        <CardHeader>
          <CardTitle>Completing sign-in</CardTitle>
          <CardDescription>
            {error ? 'We could not complete secure sign-in.' : 'Setting up your secure session…'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!error && (
            <div className="flex items-center gap-3 text-sm text-slate-600" role="status">
              <Loader2 aria-hidden="true" className="size-5 animate-spin text-[var(--teal-600)]" />
              <span>Please wait.</span>
            </div>
          )}
          {error && (
            <p className="text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          {exchange.error && exchangeInput.current && (
            <Button
              className="w-full"
              type="button"
              onClick={retryExchange}
            >
              Try again
            </Button>
          )}
          {error && (
            <Button
              className="w-full"
              type="button"
              variant={exchange.error ? 'outline' : 'default'}
              onClick={() => window.location.replace(siteHref('/login'))}
            >
              Start sign-in again
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
