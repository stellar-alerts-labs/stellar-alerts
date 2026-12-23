import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    payment: {
      findFirst: vi.fn(),
    },
  },
}));

const mockEnv = vi.hoisted(() => ({
  APP_URL: 'https://app.stellar-alerts.test',
  JWT_SECRET: 'test-jwt-secret-for-receipt-routes',
  RECEIPT_TOKEN_SECRET: 'test-receipt-token-route-secret-0123456789abcdef',
}));

vi.mock('../../../config/env', () => ({ env: mockEnv }));

vi.mock('../../../lib/prisma', () => ({
  prisma: mockPrisma,
  prismaRead: mockPrisma,
}));

vi.mock('../../../middleware/auth.middleware', () => ({
  authenticateHook: vi.fn(async (request: { headers: { authorization?: string }; user?: { id: string; email: string } }) => {
    const authHeader = request.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      const { AuthenticationError } = await import('../../../lib/errors');
      throw new AuthenticationError(
        'You must be logged in to perform this action.',
        'AUTH_REQUIRED',
      );
    }
    request.user = { id: 'user-1', email: 'owner@example.com' };
  }),
}));

vi.mock('../payments.service', () => ({
  paymentsService: {},
}));

vi.mock('../../security/address-poisoning.service', () => ({
  addressPoisoningDetector: { getQuarantinedTransactions: vi.fn() },
}));

import { AppError } from '../../../lib/errors';
import { signReceiptToken, verifyReceiptToken } from '../receipt-token.service';
import { paymentsRoutes } from '../payments.routes';

const FULL_SENDER = 'GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR';
const TX_HASH = '7685776ceebcb978f1c425797e12ed9d59a69643a4114e48d84f0965f1878ab9';

const OWNED_PAYMENT = {
  id: 'pay-1',
  txHash: TX_HASH,
  fromAddress: FULL_SENDER,
  amount: '125.5000000',
  asset: 'USDC',
  assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  memo: 'Invoice 42',
  receivedAt: new Date('2026-12-01T10:30:00.000Z'),
  wallet: { userId: 'user-1' },
};

describe('Payment receipt link routes (#1078)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify({ routerOptions: { maxParamLength: 1024 } });
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof AppError) {
        return reply.status(error.statusCode).send({
          error: { code: error.code, message: error.message },
        });
      }
      return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal error' } });
    });
    await app.register(paymentsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /payments/:id/receipt-link', () => {
    it('requires authentication', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/payments/pay-1/receipt-link',
      });

      expect(response.statusCode).toBe(401);
      expect(mockPrisma.payment.findFirst).not.toHaveBeenCalled();
    });

    it('mints a signed receipt link scoped to the payment for its owner', async () => {
      mockPrisma.payment.findFirst.mockResolvedValue(OWNED_PAYMENT);

      const response = await app.inject({
        method: 'POST',
        url: '/payments/pay-1/receipt-link',
        headers: { authorization: 'Bearer session-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.token).toBeTypeOf('string');
      expect(body.receiptUrl).toBe(
        `https://app.stellar-alerts.test/receipts/${body.token}`,
      );
      expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());

      const verification = verifyReceiptToken(body.token, {
        secret: mockEnv.RECEIPT_TOKEN_SECRET,
      });
      expect(verification).toMatchObject({ valid: true, paymentId: 'pay-1' });
    });

    it('returns 404 when the payment does not exist', async () => {
      mockPrisma.payment.findFirst.mockResolvedValue(null);

      const response = await app.inject({
        method: 'POST',
        url: '/payments/missing/receipt-link',
        headers: { authorization: 'Bearer session-token' },
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('NOT_FOUND');
    });

    it("refuses to mint a link for another user's payment", async () => {
      mockPrisma.payment.findFirst.mockResolvedValue({
        ...OWNED_PAYMENT,
        wallet: { userId: 'someone-else' },
      });

      const response = await app.inject({
        method: 'POST',
        url: '/payments/pay-1/receipt-link',
        headers: { authorization: 'Bearer session-token' },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /payments/public-receipt/:token', () => {
    it('returns sanitized receipt fields without authentication or workspace metadata', async () => {
      const { token } = signReceiptToken('pay-1', {
        secret: mockEnv.RECEIPT_TOKEN_SECRET,
      });
      mockPrisma.payment.findFirst.mockResolvedValue({
        id: 'pay-1',
        txHash: TX_HASH,
        fromAddress: FULL_SENDER,
        amount: '125.5000000',
        asset: 'USDC',
        assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
        memo: 'Invoice 42',
        receivedAt: new Date('2026-12-01T10:30:00.000Z'),
      });

      const response = await app.inject({
        method: 'GET',
        url: `/payments/public-receipt/${token}`,
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.receipt).toEqual({
        txHash: TX_HASH,
        amount: '125.5000000',
        asset: 'USDC',
        assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
        memo: 'Invoice 42',
        timestamp: '2026-12-01T10:30:00.000Z',
        sender: 'GAIH3U...QJZNSR',
        stellarExpertUrl: expect.stringMatching(
          new RegExp(`^https://stellar\\.expert/explorer/(public|testnet)/tx/${TX_HASH}$`),
        ),
      });
      expect(Object.keys(body.receipt).sort()).toEqual([
        'amount',
        'asset',
        'assetIssuer',
        'memo',
        'sender',
        'stellarExpertUrl',
        'timestamp',
        'txHash',
      ]);

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain(FULL_SENDER);
      expect(serialized).not.toMatch(/workspace|walletId|userId|email/i);
    });

    it('rejects an expired token with 410 Gone', async () => {
      const { token } = signReceiptToken('pay-1', {
        secret: mockEnv.RECEIPT_TOKEN_SECRET,
        ttlSeconds: 30,
        now: Date.now() - 60_000,
      });

      const response = await app.inject({
        method: 'GET',
        url: `/payments/public-receipt/${token}`,
      });

      expect(response.statusCode).toBe(410);
      expect(response.json().error.code).toBe('RECEIPT_TOKEN_EXPIRED');
      expect(mockPrisma.payment.findFirst).not.toHaveBeenCalled();
    });

    it('rejects a tampered token with 400 and never queries the payment', async () => {
      const { token } = signReceiptToken('pay-1', {
        secret: mockEnv.RECEIPT_TOKEN_SECRET,
      });
      const [payload, expiry, signature] = token.split('.');
      const lastChar = signature.at(-1);
      const tampered = `${payload}.${expiry}.${signature.slice(0, -1)}${lastChar === 'A' ? 'B' : 'A'}`;

      const response = await app.inject({
        method: 'GET',
        url: `/payments/public-receipt/${tampered}`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('INVALID_RECEIPT_TOKEN');
      expect(mockPrisma.payment.findFirst).not.toHaveBeenCalled();
    });

    it('accepts a token for a long payment id under the raised param limit', async () => {
      const longPaymentId = 'cm4z8r2q90000abcd1234efgh5678ijkl9012mnop3456qrst7890uvwx';
      const { token } = signReceiptToken(longPaymentId, {
        secret: mockEnv.RECEIPT_TOKEN_SECRET,
      });
      expect(token.length).toBeGreaterThan(100);
      mockPrisma.payment.findFirst.mockResolvedValue({
        id: longPaymentId,
        txHash: TX_HASH,
        fromAddress: FULL_SENDER,
        amount: '1.0000000',
        asset: 'XLM',
        assetIssuer: null,
        memo: null,
        receivedAt: new Date('2026-12-01T10:30:00.000Z'),
      });

      const response = await app.inject({
        method: 'GET',
        url: `/payments/public-receipt/${token}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().receipt).toMatchObject({
        txHash: TX_HASH,
        asset: 'XLM',
        memo: null,
      });
    });

    it('returns 404 when the signed payment no longer exists', async () => {
      const { token } = signReceiptToken('deleted-payment', {
        secret: mockEnv.RECEIPT_TOKEN_SECRET,
      });
      mockPrisma.payment.findFirst.mockResolvedValue(null);

      const response = await app.inject({
        method: 'GET',
        url: `/payments/public-receipt/${token}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });
});
