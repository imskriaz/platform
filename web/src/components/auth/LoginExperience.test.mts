import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const experienceURL = new URL('./LoginExperience.tsx', import.meta.url);
const codeInputURL = new URL('./OtpCodeInput.tsx', import.meta.url);
const themeURL = new URL('../../../../themes/community/src/theme.tsx', import.meta.url);
const globalStylesURL = new URL('../../app/globals.css', import.meta.url);

test('sign-in submit fills preserve strong-color contrast in every appearance mode', async () => {
  const source = await readFile(experienceURL, 'utf8');
  assert.match(source, /bg-\[var\(--accent-strong\)\]/u);
  assert.match(source, /hover:bg-\[var\(--accent-strong\)\]/u);
  assert.doesNotMatch(source, /bg-\[var\(--accent\)\]/u);
});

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
  assert.match(source, /Use password instead/);
  assert.match(source, /Use a one-time code instead/);
  assert.doesNotMatch(source, /aria-label="Sign-in method"/);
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

test('prefills the development administrator identity without shipping it to production', async () => {
  const source = await readFile(experienceURL, 'utf8');
  assert.match(source, /process\.env\.NODE_ENV === 'development' \? 'email' : null/);
  assert.match(source, /email: process\.env\.NODE_ENV === 'development' \? 'admin@domain\.com' : ''/);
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
  assert.match(experienceSource, /autoFocus=\{!code\}/u);
});

test('delegates the authentication frame to the Site theme and keeps a focused OTP dialog', async () => {
  const [source, theme] = await Promise.all([readFile(experienceURL, 'utf8'), readFile(themeURL, 'utf8')]);

  assert.match(source, /<Dialog open=\{verificationOpen\}/);
  assert.match(source, /<theme\.Auth siteName=\{siteName\} siteIconUrl=/);
  assert.match(source, /if \(!code\) event\.preventDefault\(\)/);
  assert.match(theme, /aria-label=\{`Sign in to \$\{siteName\}`\}/);
  assert.match(theme, /lg:grid-cols-\[minmax\(var\(--site-navigation-width\),0\.9fr\)_minmax\(0,1\.1fr\)\]/);
  assert.match(theme, /hidden place-items-center p-\[var\(--site-section-gap\)\] text-\[var\(--site-on-primary\)\] lg:grid/);
  assert.match(theme, /lg:items-center/);
  assert.match(theme, /max-w-\[var\(--site-form-width\)\]/);
  assert.match(theme, /\{initials\(siteName\)\}/);
  assert.match(theme, /siteIconUrl \? <img/);
  assert.match(theme, /<p className="mt-0\.5 truncate text-base font-semibold">\s*\{siteName\}\s*<\/p>/u);
  assert.doesNotMatch(`${source}\n${theme}`, /radial-gradient|shadow-2xl/);
  assert.doesNotMatch(source, /Checking sign-in options/);
});

test('uses the official international phone input with E.164 output and compact labels', async () => {
  const [source, codeInput] = await Promise.all([readFile(experienceURL, 'utf8'), readFile(codeInputURL, 'utf8')]);

  assert.match(source, /from '@intl-tel-input\/react'/);
  assert.match(source, /loadUtils=\{\(\) => import\('intl-tel-input\/utils'\)\}/);
  assert.match(source, /onChangeNumber=\{onChange\}/);
  assert.match(source, /onChangeValidity=\{onPhoneValidityChange\}/);
  assert.match(source, /initialCountry="bd"/);
  assert.match(source, /allowedNumberTypes=\{\['MOBILE'\]\}/);
  assert.match(source, /nationalMode/);
  assert.match(source, /placeholderNumberType="MOBILE"/);
  assert.match(source, /separateDialCode=\{false\}/);
  assert.match(source, /strictMode/);
  assert.match(source, /htmlFor="sign-in-identity"/);
  assert.match(source, /htmlFor="sign-in-password"/);
  assert.match(source, /<label className="sr-only" htmlFor="sign-in-identity">/);
  assert.match(source, /<label className="sr-only" htmlFor="sign-in-password">/);
  assert.match(source, /<Button className="mt-2 !h-11 w-full/);
  assert.match(source, /aria-invalid=\{invalid\}/);
  assert.doesNotMatch(source, /sign-in-identity-help/);
  assert.doesNotMatch(source, /Include your country code/);
  assert.match(source, /id="sign-in-error"/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /h-11/);
  assert.match(codeInput, /aria-describedby=\{errorMessageId\}/);
  assert.match(codeInput, /aria-invalid=\{Boolean\(errorMessageId\)\}/);
});

test('keeps icon fields clear at every Site Design System density', async () => {
  const [source, globalStyles] = await Promise.all([
    readFile(experienceURL, 'utf8'),
    readFile(globalStylesURL, 'utf8'),
  ]);

  assert.match(source, /className="login-icon-field h-11/);
  assert.match(source, /className="login-icon-field login-password-field h-11/);
  assert.match(source, /start-\[var\(--site-input-padding\)\]/);
  assert.match(source, /size-\[var\(--site-icon-size\)\]/);
  assert.match(globalStyles, /:where\(\[data-site-theme\]\) :where\(input, select, textarea\):not\(:where\(\.radix-themes \*\)\) \{/u);
  assert.match(globalStyles, /:where\(\[data-site-theme\]\) :where\(input, select, textarea\):not\(:where\(\.radix-themes \*\)\):focus-visible \{/u);
  assert.doesNotMatch(globalStyles, /\.site-theme-community :is\(input, select, textarea\)/u);
  assert.match(globalStyles, /:where\(\[data-site-theme\]\) \.login-icon-field \{\s*padding-inline-start: calc\(var\(--site-input-padding\) \+ var\(--site-icon-size\) \+ var\(--site-component-gap\)\);/u);
  assert.match(globalStyles, /:where\(\[data-site-theme\]\) \.login-password-field \{\s*padding-inline-end: calc\(var\(--site-input-padding\) \+ var\(--site-control-height\)\);/u);
});

test('validates the phone locally and serializes overlapping authentication actions', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /if \(identityType === 'phone' && !phoneValid\)/);
  assert.match(source, /Enter a valid mobile number\./);
  assert.match(source, /aria-busy=\{busy\}/);
  assert.match(source, /disabled=\{code\.length !== 6 \|\| busy \|\| secondsRemaining === 0\}/);
  assert.match(source, /closeDisabled=\{requestOtp\.isPending \|\| verifyOtp\.isPending\}/);
  assert.match(source, /error\.code === 'network_unavailable'/);
  assert.match(source, /error\.code === 'otp_request_limited'/);
});

test('keeps the login form concise without repeated sign-in copy', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.doesNotMatch(source, /<h1[^>]*>Sign in<\/h1>/);
  assert.doesNotMatch(source, /Use the phone number or email address connected to your account\.\s*<\/p>/);
});

test('derives the expiry countdown from the authoritative server duration', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /result\.expires_in/);
  assert.match(source, /setExpiresAt\(Date\.now\(\) \+ result\.expires_in \* 1_000\)/);
  assert.match(source, /Expires in/);
  assert.match(source, /secondsRemaining === 0/);
  assert.doesNotMatch(source, /resend.*setTimeout|setTimeout.*resend/is);
});

test('prefills development codes without exposing implementation copy', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /setCode\(result\.dev_code \?\? ''\)/);
  assert.doesNotMatch(source, /Local test code|developmentCode/);
  assert.match(source, /'Resend code'/);
});

test('gives an actionable recovery path when code delivery is unavailable', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /error\.code === 'authentication_unavailable'/u);
  assert.match(source, /Use your password instead, or contact the Site administrator\./u);
});
