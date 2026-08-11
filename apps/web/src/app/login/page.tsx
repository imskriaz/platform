'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useRequestOtp, useVerifyOtp } from '@alumnicommons/api-client';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@alumnicommons/ui';
import { BrowserSignIn } from '@/components/auth/BrowserSignIn';
import { useSiteHref } from '@/components/SitePathProvider';
import { safeLocalPath } from '@/lib/safeLocalPath';

export default function LoginPage() {
  const searchParams = useSearchParams();
  const returnPath = safeLocalPath(searchParams.get('next'));

  return (
    <BrowserSignIn
      returnPath={returnPath}
      brokerContent={<BrokerOtpLogin returnPath={returnPath} />}
    />
  );
}

function BrokerOtpLogin({ returnPath }: { returnPath: string }) {
  const siteHref = useSiteHref();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');

  const requestOtp = useRequestOtp({
    onSuccess: (result) => {
      setDevelopmentCode(result.dev_code ?? '');
      setStep('code');
    },
  });
  const verifyOtp = useVerifyOtp({
    onSuccess: () => window.location.replace(siteHref(returnPath)),
  });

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
          <CardTitle>Sign in to AlumniCommons</CardTitle>
          <CardDescription>Use the verified email for your user.</CardDescription>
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
                  required
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              {requestOtp.error && (
                <p className="text-sm text-red-700" role="alert">
                  {requestOtp.error.message}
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
                Code sent for <strong>{email}</strong>.
              </p>
              {developmentCode && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  Development code: <strong>{developmentCode}</strong>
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
                  onChange={(event) => setCode(event.target.value)}
                />
              </label>
              {verifyOtp.error && (
                <p className="text-sm text-red-700" role="alert">
                  {verifyOtp.error.message}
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
