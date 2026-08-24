import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateOtp,
  generateToken,
  hashOtp,
  hashesMatch,
  hashPassword,
  PasswordKdfAdmission,
  PasswordKdfBusyError,
  validOpaqueValue,
  verifyPassword,
} from './crypto.ts';
import { normalizeEmail, normalizePhone, validEmail, validPhone } from './validation.ts';

test('generates bounded OTP and session credentials', () => {
  assert.match(generateOtp(), /^\d{6}$/u);
  const token = generateToken();
  assert.equal(validOpaqueValue(token), true);
  assert.equal(validOpaqueValue(`${token}x`), false);
  assert.equal(validOpaqueValue('short'), false);
});

test('hashes OTP values with a constant-time comparable HMAC', () => {
  const pepper = Buffer.from('0123456789abcdef0123456789abcdef');
  const expected = hashOtp('123456', pepper);
  assert.equal(hashesMatch(hashOtp('123456', pepper), expected), true);
  assert.equal(hashesMatch(hashOtp('654321', pepper), expected), false);
});

test('normalizes and bounds email credentials', () => {
  assert.equal(normalizeEmail(' Member@Example.com '), 'member@example.com');
  assert.equal(validEmail('member+mobile@example.com'), true);
  for (const value of ['', 'missing-at.example.com', '@example.com', 'member@', 'a@@b.test', 'a\u0000@b.test']) {
    assert.equal(validEmail(value), false);
  }
});

test('normalizes phone credentials to canonical E.164 format', () => {
  assert.equal(normalizePhone(' +880 (1700) 000-101 '), '+8801700000101');
  assert.equal(validPhone('+8801700000101'), true);
  for (const value of ['', '01700000101', '+0123', '+880-1700-000101', '+8801700000101x']) {
    assert.equal(validPhone(value), false);
  }
});

test('hashes and verifies passwords with the canonical scrypt format', async () => {
  const salt = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex');
  const encoded = await hashPassword('Welcome123!', salt);

  assert.match(encoded, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/u);
  assert.equal(encoded.includes('Welcome123!'), false);
  assert.equal(await verifyPassword('Welcome123!', encoded), true);
  assert.equal(await verifyPassword('WrongPassword!', encoded), false);
});

test('rejects malformed and unsupported password hashes', async () => {
  for (const encoded of [
    '',
    'argon2$16384$8$1$AAECAwQFBgcICQoLDA0ODw$digest',
    'scrypt$32768$8$1$AAECAwQFBgcICQoLDA0ODw$digest',
    'scrypt$16384$8$1$short$digest',
    'scrypt$16384$8$1$AAECAwQFBgcICQoLDA0ODw$digest$extra',
  ]) {
    assert.equal(await verifyPassword('Welcome123!', encoded), false);
  }
});

test('bounds active and queued password KDF work', async () => {
  const admission = new PasswordKdfAdmission(1, 1);
  let releaseActive: (() => void) | undefined;
  let started = 0;
  const activeGate = new Promise<void>((resolve) => { releaseActive = resolve; });
  const first = admission.run(async () => {
    started += 1;
    await activeGate;
  });
  const second = admission.run(async () => { started += 1; });

  await assert.rejects(
    admission.run(async () => undefined),
    PasswordKdfBusyError,
  );
  assert.equal(started, 1);
  releaseActive?.();
  await Promise.all([first, second]);
  assert.equal(started, 2);
});
