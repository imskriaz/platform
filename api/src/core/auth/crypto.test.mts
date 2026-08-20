import assert from 'node:assert/strict';
import test from 'node:test';
import { generateOtp, generateToken, hashOtp, hashesMatch, validOpaqueValue } from './crypto.ts';
import { normalizeEmail, validEmail } from './validation.ts';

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
