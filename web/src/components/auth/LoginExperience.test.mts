import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const experienceURL = new URL('./LoginExperience.tsx', import.meta.url);
const codeInputURL = new URL('./OtpCodeInput.tsx', import.meta.url);
const themeURL = new URL('../../../../packages/theme-alumnicommons/src/theme.tsx', import.meta.url);

test('offers only sign-in methods reported as available and falls back safely', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /type IdentityType = 'phone' \| 'email'/);
  assert.match(source, /type SignInMode = 'otp' \| 'password'/);
  assert.match(source, /useAuthMethods\(\{ retry: false \}\)/);
  assert.match(source, /otpAvailability\[identityType\]/);
  assert.match(source, /mode === 'password' && otpAvailable/);
  assert.match(source, /mode === 'otp' && passwordAvailable/);
  assert.match(source, /authMethods\.isError/);
  assert.match(source, /Code sign-in is unavailable right now\. You can still use your password\./);
  assert.match(source, /useRequestOtp/);
  assert.match(source, /useVerifyOtp/);
  assert.match(source, /useVerifyPassword/);
  assert.match(source, /label="Phone"/);
  assert.match(source, /label="Email"/);
  assert.match(source, /Text me a code instead/);
  assert.match(source, /Email me a code instead/);
  assert.doesNotMatch(source, />[^<{]*OTP[^<{]*</);
  assert.doesNotMatch(source, /Create an Account/);
});

test('preserves phone, email, password, and per-identity method choices while switching', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /Record<IdentityType, string>/);
  assert.match(source, /SignInModePreferences/);
  assert.match(source, /\[identityType\]: value/);
  assert.match(source, /setPasswords\(\(current\) => \(\{ \.\.\.current, \[identityType\]: event\.target\.value \}\)\)/);
  assert.match(source, /\[identityType\]: nextMode/);
  assert.doesNotMatch(source, /setPasswords\([^\n]*''/);
});

test('starts on the only available code identity without overriding an explicit identity choice', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /selectedIdentityType \?\? preferredCodeIdentity\(otpAvailability\)/);
  assert.match(source, /if \(availability\.phone\) return 'phone'/);
  assert.match(source, /if \(availability\.email\) return 'email'/);
  assert.match(source, /setSelectedIdentityType\(nextType\)/);
});

test('provides an accessible six-place OTP input with paste and keyboard navigation', async () => {
  const source = await readFile(codeInputURL, 'utf8');
  const experienceSource = await readFile(experienceURL, 'utf8');

  assert.match(source, /const CODE_LENGTH = 6/);
  assert.match(source, /aria-label=\{`Digit \$\{index \+ 1\} of \$\{CODE_LENGTH\}`\}/);
  assert.match(source, /one-time-code/);
  assert.match(source, /normalized\.length > 1/);
  assert.match(source, /handlePaste/);
  assert.match(source, /ArrowLeft/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /index === 0 && !value/);
  assert.match(experienceSource, /autoFocus=\{!developmentCode\}/);
});

test('delegates the authentication frame to the Site theme and keeps a focused OTP dialog', async () => {
  const [source, theme] = await Promise.all([readFile(experienceURL, 'utf8'), readFile(themeURL, 'utf8')]);

  assert.match(source, /<Dialog open=\{verificationOpen\}/);
  assert.match(source, /<theme\.Auth siteName=\{siteName\}>/);
  assert.match(theme, /aria-label=\{`Sign in to \$\{siteName\}`\}/);
  assert.match(theme, /lg:items-center/);
  assert.match(theme, /items-start/);
  assert.match(theme, /\{initials\(siteName\)\}/);
  assert.match(theme, />\{siteName\}<\/p>/);
  assert.doesNotMatch(`${source}\n${theme}`, /radial-gradient|shadow-2xl/);
});

test('uses visible labels, error relationships, live status, and mobile-sized controls', async () => {
  const [source, codeInput] = await Promise.all([readFile(experienceURL, 'utf8'), readFile(codeInputURL, 'utf8')]);

  assert.match(source, /htmlFor="sign-in-identity"/);
  assert.match(source, /htmlFor="sign-in-password"/);
  assert.match(source, /aria-invalid=\{Boolean\(error\)\}/);
  assert.match(source, /aria-describedby=\{`sign-in-identity-help/);
  assert.match(source, /id="sign-in-error"/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /h-11/);
  assert.match(source, /Include your country code, such as \+44 or \+1\./);
  assert.match(codeInput, /aria-describedby=\{errorMessageId\}/);
  assert.match(codeInput, /aria-invalid=\{Boolean\(errorMessageId\)\}/);
});

test('derives the expiry countdown from the authoritative server duration', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /result\.expires_in/);
  assert.match(source, /setExpiresAt\(Date\.now\(\) \+ result\.expires_in \* 1_000\)/);
  assert.match(source, /Code expires in/);
  assert.match(source, /secondsRemaining === 0/);
  assert.doesNotMatch(source, /resend.*setTimeout|setTimeout.*resend/is);
});

test('gives an actionable recovery path when code delivery is unavailable', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /error\.code === 'authentication_unavailable'/u);
  assert.match(source, /Use your password instead, or contact the Site administrator\./u);
});
