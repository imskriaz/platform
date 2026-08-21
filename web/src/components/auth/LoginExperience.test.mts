import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const experienceURL = new URL('./LoginExperience.tsx', import.meta.url);
const codeInputURL = new URL('./OtpCodeInput.tsx', import.meta.url);

test('keeps login focused on the implemented email OTP authentication contract', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /type="email"/);
  assert.match(source, /useRequestOtp/);
  assert.match(source, /useVerifyOtp/);
  assert.match(source, /Resend code/);
  assert.match(source, /Change email/);
  assert.doesNotMatch(source, /Use Password/);
  assert.doesNotMatch(source, /Create an Account/);
});

test('provides an accessible six-place OTP input with paste and keyboard navigation', async () => {
  const source = await readFile(codeInputURL, 'utf8');

  assert.match(source, /const CODE_LENGTH = 6/);
  assert.match(source, /aria-label=\{`Digit \$\{index \+ 1\} of \$\{CODE_LENGTH\}`\}/);
  assert.match(source, /one-time-code/);
  assert.match(source, /normalized\.length > 1/);
  assert.match(source, /handlePaste/);
  assert.match(source, /ArrowLeft/);
  assert.match(source, /ArrowRight/);
});

test('uses a focused OTP dialog and intentional desktop and mobile compositions', async () => {
  const source = await readFile(experienceURL, 'utf8');

  assert.match(source, /<Dialog open=\{verificationOpen\}/);
  assert.match(source, /lg:grid-cols-/);
  assert.match(source, /lg:hidden/);
  assert.match(source, /hidden min-h-screen.*lg:flex/);
});
