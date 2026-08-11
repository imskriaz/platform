'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useBrowserAuthConfig, useStartBrowserAuth } from '@alumnicommons/api-client';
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

export function BrowserSignIn({
  returnPath,
  brokerContent,
}: {
  returnPath: string;
  brokerContent?: ReactNode;
}) {
  const config = useBrowserAuthConfig({ retry: false });
  const safeReturnPath = safeLocalPath(returnPath);

  if (config.isLoading) {
    return <AuthStatusCard message="Checking sign-in…" />;
  }
  if (config.error) {
    return (
      <AuthStatusCard
        error={config.error.message}
        message="Sign-in is temporarily unavailable."
        onRetry={() => config.refetch()}
      />
    );
  }
  if (config.data?.is_broker) {
    return brokerContent ?? <BrokerLoginRedirect returnPath={safeReturnPath} />;
  }
  return <TargetSignInRedirect returnPath={safeReturnPath} />;
}

function BrokerLoginRedirect({ returnPath }: { returnPath: string }) {
  const siteHref = useSiteHref();

  useEffect(() => {
    const loginPath = `/login?next=${encodeURIComponent(returnPath)}`;
    window.location.replace(siteHref(loginPath));
  }, [returnPath, siteHref]);

  return <AuthStatusCard message="Opening secure sign-in…" />;
}

function TargetSignInRedirect({ returnPath }: { returnPath: string }) {
  const attempted = useRef(false);
  const start = useStartBrowserAuth({
    onSuccess: (result) => window.location.assign(result.authorization_url),
  });
  const mutate = start.mutate;

  useEffect(() => {
    if (attempted.current) {
      return;
    }
    attempted.current = true;
    mutate({ return_path: returnPath });
  }, [mutate, returnPath]);

  return (
    <AuthStatusCard
      error={start.error?.message}
      message={start.error ? 'We could not open secure sign-in.' : 'Taking you to secure sign-in…'}
      onRetry={
        start.error
          ? () => {
              start.reset();
              mutate({ return_path: returnPath });
            }
          : undefined
      }
    />
  );
}

function AuthStatusCard({
  message,
  error,
  onRetry,
}: {
  message: string;
  error?: string;
  onRetry?: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl">
        <CardHeader>
          <CardTitle>Sign in to AlumniCommons</CardTitle>
          <CardDescription>{message}</CardDescription>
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
          {onRetry && (
            <Button className="w-full" type="button" onClick={onRetry}>
              Try again
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
