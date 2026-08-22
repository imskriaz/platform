import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const experienceURL = new URL('./LoginExperience.tsx', import.meta.url);
const codeInputURL = new URL('./OtpCodeInput.tsx', import.meta.url);
const themeURL = new URL('../../../../packages/theme-alumnicommons/src/theme.tsx', import.meta.url);

test('exposes the four implemented sign-in combinations through two compact controls', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /type IdentityType = 'phone' \| 'email'/);
  assert.match(source, /type SignInMode = 'otp' \| 'password'/);
  assert.match(source, /useRequestOtp/);
  assert.match(source, /useVerifyOtp/);
  assert.match(source, /useVerifyPassword/);
  assert.match(source, /label="Phone"/);
  assert.match(source, /label="Email"/);
  assert.match(source, /Use Password Instead/);
  assert.match(source, /Use OTP Instead/);
  assert.match(source, /Resend OTP via/);
  assert.doesNotMatch(source, /Create an Account/);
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
  assert.doesNotMatch(`${source}\n${theme}`, /radial-gradient|shadow-2xl/);
});
