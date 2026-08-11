import { BrowserSignIn } from '@/components/auth/BrowserSignIn';

export function LoginRedirect({ next }: { next: string }) {
  return <BrowserSignIn returnPath={next} />;
}
