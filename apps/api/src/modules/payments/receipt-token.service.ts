import crypto from 'crypto';
import { env } from '../../config/env';

/**
 * Stateless, HMAC-signed public payment receipt tokens (#1078).
 *
 * Freelancers and personal users share a read-only receipt URL with clients
 * instead of a raw block-explorer link. The URL path contains a self-contained
 * token carrying the payment id and expiry, authenticated with a domain-
 * separated HMAC-SHA256 signature. Verification needs no database row (only
 * the payment lookup afterwards), so a receipt link can be checked without
 * storing per-link state.
 *
 * Token format: `<base64url(paymentId)>.<unix expiry>.<base64url HMAC-SHA256>`.
 * The payload stays compact so a typical token is well under Fastify's default
 * route-parameter length limit. The signature covers the exact encoded payment
 * id and expiry, so changing either invalidates the token. Signatures are
 * compared with `crypto.timingSafeEqual`, matching the signed-link pattern used
 * for export downloads and one-click email actions.
 */

const SIGNING_LABEL = 'receipt-token:v1';
const PAYLOAD_PATTERN = /^[A-Za-z0-9_-]+$/;
const EXPIRY_PATTERN = /^\d+$/;
const SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_TOKEN_LENGTH = 1024;
const MAX_PAYMENT_ID_LENGTH = 64;

/** Receipt links live in client inboxes, so default to 30 days. */
export const DEFAULT_RECEIPT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface SignedReceiptToken {
  token: string;
  expiresAt: Date;
}

export type ReceiptTokenVerification =
  | { valid: true; paymentId: string; expiresAt: Date }
  | { valid: false; reason: 'invalid' | 'expired' };

export interface SignReceiptTokenOptions {
  /** Override the configured signing secret (used by tests). */
  secret?: string;
  /** Token lifetime in seconds. Defaults to 30 days. */
  ttlSeconds?: number;
  /** Current time in milliseconds (used by tests). */
  now?: number;
}

export interface VerifyReceiptTokenOptions {
  /** Override the configured signing secret (used by tests). */
  secret?: string;
  /** Current time in milliseconds (used by tests). */
  now?: number;
}

function resolveSecret(secret?: string): string {
  const resolved = secret ?? env.RECEIPT_TOKEN_SECRET ?? env.JWT_SECRET;
  if (!resolved) {
    throw new Error('A signing secret is required to create or verify receipt tokens.');
  }
  return resolved;
}

function deriveKey(secret: string): Buffer {
  return crypto.createHmac('sha256', secret).update(SIGNING_LABEL).digest();
}

function computeSignature(secret: string, encodedPaymentId: string, exp: number): Buffer {
  return crypto
    .createHmac('sha256', deriveKey(secret))
    .update(`${SIGNING_LABEL}:${encodedPaymentId}:${exp}`)
    .digest();
}

/**
 * Mints a signed receipt token scoped to exactly one payment.
 */
export function signReceiptToken(
  paymentId: string,
  options: SignReceiptTokenOptions = {},
): SignedReceiptToken {
  const trimmedPaymentId = paymentId.trim();
  if (!trimmedPaymentId || trimmedPaymentId.length > MAX_PAYMENT_ID_LENGTH) {
    throw new Error('A valid payment id is required to sign a receipt token.');
  }

  const ttlSeconds = options.ttlSeconds ?? DEFAULT_RECEIPT_TOKEN_TTL_SECONDS;
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error('Receipt token TTL must be a positive integer number of seconds.');
  }

  const now = options.now ?? Date.now();
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const encodedPaymentId = Buffer.from(trimmedPaymentId, 'utf8').toString('base64url');
  const signature = computeSignature(resolveSecret(options.secret), encodedPaymentId, exp)
    .toString('base64url');

  return {
    token: `${encodedPaymentId}.${exp}.${signature}`,
    expiresAt: new Date(exp * 1000),
  };
}

/**
 * Verifies a receipt token's shape, HMAC signature, and expiry. Never throws:
 * malformed or tampered tokens report `invalid` and stale-but-authentic
 * tokens report `expired`, so callers can map them to distinct HTTP states.
 */
export function verifyReceiptToken(
  token: unknown,
  options: VerifyReceiptTokenOptions = {},
): ReceiptTokenVerification {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return { valid: false, reason: 'invalid' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, reason: 'invalid' };

  const [encodedPaymentId, expiryPart, signaturePart] = parts;
  if (
    !PAYLOAD_PATTERN.test(encodedPaymentId) ||
    !EXPIRY_PATTERN.test(expiryPart) ||
    !SIGNATURE_PATTERN.test(signaturePart)
  ) {
    return { valid: false, reason: 'invalid' };
  }

  const exp = Number(expiryPart);
  if (!Number.isSafeInteger(exp) || exp <= 0) {
    return { valid: false, reason: 'invalid' };
  }

  let paymentId: string;
  try {
    paymentId = Buffer.from(encodedPaymentId, 'base64url').toString('utf8');
  } catch {
    return { valid: false, reason: 'invalid' };
  }

  const trimmedPaymentId = paymentId.trim();
  if (
    !trimmedPaymentId ||
    trimmedPaymentId !== paymentId ||
    trimmedPaymentId.length > MAX_PAYMENT_ID_LENGTH
  ) {
    return { valid: false, reason: 'invalid' };
  }

  const expected = computeSignature(resolveSecret(options.secret), encodedPaymentId, exp);
  const provided = Buffer.from(signaturePart, 'base64url');
  if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
    return { valid: false, reason: 'invalid' };
  }

  const now = options.now ?? Date.now();
  if (exp * 1000 <= now) {
    return { valid: false, reason: 'expired' };
  }

  return {
    valid: true,
    paymentId: trimmedPaymentId,
    expiresAt: new Date(exp * 1000),
  };
}
