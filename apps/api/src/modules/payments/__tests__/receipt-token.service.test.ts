import { describe, it, expect } from 'vitest';
import {
  DEFAULT_RECEIPT_TOKEN_TTL_SECONDS,
  signReceiptToken,
  verifyReceiptToken,
} from '../receipt-token.service';

const SECRET = 'test-receipt-token-secret-0123456789abcdef';
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[0-9]+\.[A-Za-z0-9_-]{43}$/;

describe('receipt-token.service (#1078)', () => {
  it('signs and verifies a receipt token scoped to a single payment', () => {
    const signed = signReceiptToken('pay-123', { secret: SECRET, now: NOW });

    expect(signed.expiresAt.getTime()).toBe(
      NOW + DEFAULT_RECEIPT_TOKEN_TTL_SECONDS * 1000,
    );
    expect(signed.token).toMatch(TOKEN_PATTERN);
    expect(signed.token.split('.')).toHaveLength(3);

    const result = verifyReceiptToken(signed.token, { secret: SECRET, now: NOW + 1000 });
    expect(result).toEqual({
      valid: true,
      paymentId: 'pay-123',
      expiresAt: signed.expiresAt,
    });
  });

  it('keeps a token for a realistic Prisma cuid payment id under 100 chars', () => {
    const signed = signReceiptToken('cm4z8r2q90000abcd1234efgh', {
      secret: SECRET,
      now: NOW,
    });

    expect(signed.token.length).toBeLessThan(100);
  });

  it('reports an elapsed token as expired without throwing', () => {
    const signed = signReceiptToken('pay-123', {
      secret: SECRET,
      ttlSeconds: 60,
      now: NOW,
    });

    expect(
      verifyReceiptToken(signed.token, { secret: SECRET, now: NOW + 60_000 }),
    ).toEqual({ valid: false, reason: 'expired' });
  });

  it('rejects a token whose signature was tampered with', () => {
    const signed = signReceiptToken('pay-123', { secret: SECRET, now: NOW });
    const [payload, expiry, signature] = signed.token.split('.');
    const lastChar = signature.at(-1);
    const flipped = `${signature.slice(0, -1)}${lastChar === 'A' ? 'B' : 'A'}`;

    expect(
      verifyReceiptToken(`${payload}.${expiry}.${flipped}`, { secret: SECRET, now: NOW }),
    ).toEqual({ valid: false, reason: 'invalid' });
  });

  it('rejects a token whose payload was modified to point at another payment', () => {
    const first = signReceiptToken('pay-123', { secret: SECRET, now: NOW });
    const second = signReceiptToken('pay-999', { secret: SECRET, now: NOW });
    const [, firstExpiry, firstSignature] = first.token.split('.');
    const [secondPayload] = second.token.split('.');

    expect(
      verifyReceiptToken(`${secondPayload}.${firstExpiry}.${firstSignature}`, {
        secret: SECRET,
        now: NOW,
      }),
    ).toEqual({ valid: false, reason: 'invalid' });
  });

  it('rejects a token whose expiry was extended', () => {
    const signed = signReceiptToken('pay-123', {
      secret: SECRET,
      ttlSeconds: 60,
      now: NOW,
    });
    const [payload, , signature] = signed.token.split('.');
    const extendedExpiry = Math.floor(NOW / 1000) + 86_400;

    expect(
      verifyReceiptToken(`${payload}.${extendedExpiry}.${signature}`, {
        secret: SECRET,
        now: NOW,
      }),
    ).toEqual({ valid: false, reason: 'invalid' });
  });

  it('rejects a token minted with a different secret', () => {
    const signed = signReceiptToken('pay-123', { secret: SECRET, now: NOW });

    expect(
      verifyReceiptToken(signed.token, {
        secret: 'test-another-receipt-secret-0123456789abcdef',
        now: NOW,
      }),
    ).toEqual({ valid: false, reason: 'invalid' });
  });

  it.each([
    ['empty', ''],
    ['not a token', 'not-a-real-token'],
    ['too few segments', 'abc.123'],
    ['too many segments', 'a.b.c.d'],
    ['empty signature', 'abc.123.'],
    ['non-numeric expiry', `abc.12x.${'a'.repeat(43)}`],
    ['zero expiry', `abc.0.${'a'.repeat(43)}`],
    ['short signature', 'abc.123.abc'],
    ['invalid payload chars', `abc$def.123.${'a'.repeat(43)}`],
    ['wrong signature', `abc.123.${'a'.repeat(43)}`],
    ['missing payment id', `.123.${'a'.repeat(43)}`],
    ['overlong token', `abc.123.${'a'.repeat(2000)}`],
  ])('rejects a malformed token (%s) without throwing', (_label, token) => {
    expect(verifyReceiptToken(token, { secret: SECRET, now: NOW })).toEqual({
      valid: false,
      reason: 'invalid',
    });
  });

  it('rejects non-string tokens and invalid signing inputs', () => {
    expect(verifyReceiptToken(undefined, { secret: SECRET })).toEqual({
      valid: false,
      reason: 'invalid',
    });
    expect(verifyReceiptToken(123, { secret: SECRET })).toEqual({
      valid: false,
      reason: 'invalid',
    });
    expect(() => signReceiptToken('', { secret: SECRET })).toThrow();
    expect(() => signReceiptToken('   ', { secret: SECRET })).toThrow();
    expect(() => signReceiptToken('x'.repeat(65), { secret: SECRET })).toThrow();
    expect(() => signReceiptToken('pay-1', { secret: SECRET, ttlSeconds: 0 })).toThrow();
    expect(() => signReceiptToken('pay-1', { secret: SECRET, ttlSeconds: 1.5 })).toThrow();
  });
});
