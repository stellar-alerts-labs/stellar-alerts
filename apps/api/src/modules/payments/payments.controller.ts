import { FastifyRequest, FastifyReply } from 'fastify';
import { Networks } from 'stellar-sdk';
import { z } from 'zod';
import { normalizeTransactionHash, type PaymentDTO } from '@stellar-alerts/shared';
import { env } from '../../config/env';
import { stellarNetwork } from '../../config/network';
import { generateTaxExportCsv } from '../../utils/tax-exporter';
import { generateLedgerStatementPdf } from '../../utils/pdf-generator';
import { generateTransactionReceiptPdf } from '../../utils/receipt-generator';
import { prismaRead, prisma } from '../../lib/prisma';
import { paymentsService } from './payments.service';
import { addressPoisoningDetector } from '../security/address-poisoning.service';
import { CursorError, cursorSchema, limitSchema } from '../../utils/pagination';
import {
  AppError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ValidationError,
  zodValidationError,
} from '../../lib/errors';
import { signReceiptToken, verifyReceiptToken } from './receipt-token.service';

const getPaymentsSchema = z
  .object({
    // Optional: omitted by the dashboard's "All Wallets" view (see apps/web
    // src/app/(app)/dashboard/page.tsx fetchPayments), which previously 400'd here.
    walletId: z.string().optional(),
    limit: limitSchema,
    cursor: cursorSchema,
    asset: z.string().optional(),
    memo: z.string().optional(),
    dateFrom: z.coerce.date().optional(),
    dateTo: z.coerce.date().optional(),
    sortBy: z.enum(['receivedAt', 'amount', 'asset']).optional().default('receivedAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    // #1184: federate date-range queries across hot PostgreSQL and cold Parquet.
    includeArchived: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((value) => value === true || value === 'true')
      .optional()
      .default(true),
    // #1184: optional tenant workspace scope pushed down to both tiers.
    workspaceId: z.string().min(1).optional(),
  })
  .refine((data) => !data.dateFrom || !data.dateTo || data.dateFrom <= data.dateTo, {
    message: 'dateFrom must be before or equal to dateTo',
    path: ['dateFrom'],
  });

const getSummarySchema = z.object({
  walletId: z.string().optional(),
  fiat: z.string().optional(),
});

const getTaxExportSchema = z.object({
  walletId: z.string().optional(),
  format: z.enum(['cointracker', 'koinly', 'irs8949']).optional().default('cointracker'),
});

const getCrossLedgerSchema = z.object({
  walletId: z.string().optional(),
});

const estimateFeeBodySchema = z.object({
  /** Base64-encoded XDR TransactionEnvelope of the Soroban transaction to simulate */
  xdrEnvelope: z.string().min(1, 'xdrEnvelope is required'),
});

/** Public-safe projection of a payment for a shared receipt link. */
export interface PublicReceipt {
  txHash: string;
  amount: string;
  asset: string;
  assetIssuer: string | null;
  memo: string | null;
  timestamp: string;
  sender: string;
  stellarExpertUrl: string;
}

interface PublicReceiptSource {
  txHash: string;
  fromAddress: string;
  amount: { toString(): string } | string | number;
  asset: string;
  assetIssuer: string | null;
  memo: string | null;
  receivedAt: Date | string;
}

const EXPLORER_NETWORK =
  stellarNetwork.networkPassphrase === Networks.PUBLIC ? 'public' : 'testnet';

/** Truncates a sender address so a shared receipt never exposes the full account. */
export function truncateReceiptAddress(address: string, prefixLength = 6, suffixLength = 6): string {
  if (address.length <= prefixLength + suffixLength + 3) return address;
  return `${address.slice(0, prefixLength)}...${address.slice(-suffixLength)}`;
}

export function buildStellarExpertTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/${EXPLORER_NETWORK}/tx/${encodeURIComponent(txHash)}`;
}

/**
 * Maps a payment row to the strictly sanitized fields a public receipt is
 * allowed to disclose. Deliberately excludes workspace/user/wallet metadata,
 * the full sender address, and internal database identifiers.
 */
export function toPublicReceipt(payment: PublicReceiptSource): PublicReceipt {
  const receivedAt =
    payment.receivedAt instanceof Date ? payment.receivedAt : new Date(payment.receivedAt);
  return {
    txHash: payment.txHash,
    amount: payment.amount.toString(),
    asset: payment.asset,
    assetIssuer: payment.assetIssuer ?? null,
    memo: payment.memo ?? null,
    timestamp: receivedAt.toISOString(),
    sender: truncateReceiptAddress(payment.fromAddress),
    stellarExpertUrl: buildStellarExpertTxUrl(payment.txHash),
  };
}

export class PaymentsController {
  async getPayments(request: FastifyRequest, reply: FastifyReply) {
    const parsed = getPaymentsSchema.safeParse(request.query);
    if (!parsed.success) {
      throw zodValidationError(parsed, 'Invalid query');
    }
    if (!request.user) {
      throw new AuthenticationError('User not authenticated');
    }

    try {
      const result = await paymentsService.getPayments(
        request.user.id,
        parsed.data.walletId,
        parsed.data.limit,
        {
          asset: parsed.data.asset,
          memo: parsed.data.memo,
          dateFrom: parsed.data.dateFrom,
          dateTo: parsed.data.dateTo,
          sortBy: parsed.data.sortBy,
          sortOrder: parsed.data.sortOrder,
          cursor: parsed.data.cursor,
          includeArchived: parsed.data.includeArchived,
          ...(parsed.data.workspaceId ? { workspaceId: parsed.data.workspaceId } : {}),
        },
      );
      const quarantinedMap = await addressPoisoningDetector.getQuarantinedTransactions(
        result.items.map((payment) => payment.txHash),
      );
      const payments: PaymentDTO[] = result.items.map((payment) => {
        const securityWarning = quarantinedMap.get(payment.txHash);
        return {
          ...payment,
          amount: payment.amount.toString(),
          ...(securityWarning ? { isQuarantined: true, securityWarning } : {}),
        };
      });
      return reply.send({
        success: true,
        payments,
        pagination: result.pagination,
        ...((result as { meta?: unknown }).meta ? { meta: (result as { meta?: unknown }).meta } : {}),
      });
    } catch (err) {
      if (err instanceof CursorError) {
        return reply.status(400).send({ error: 'Invalid cursor', message: err.message });
      }
      throw err;
    }
  }

  async getSummary(request: FastifyRequest, reply: FastifyReply) {
    const parsed = getSummarySchema.safeParse(request.query);
    if (!parsed.success) {
      throw zodValidationError(parsed, 'Invalid query');
    }
    if (!request.user) {
      throw new AuthenticationError('User not authenticated');
    }

    const summary = await paymentsService.getPaymentsSummary(
      request.user.id,
      parsed.data.walletId,
      parsed.data.fiat,
    );
    return reply.send({ success: true, summary });
  }

  // PR placeholder for issue #533 – payment summary endpoint
  async getPaymentsSummary(request: FastifyRequest, reply: FastifyReply) {
    return this.getSummary(request, reply);
  }

  /**
   * POST /payments/estimate-fee
   *
   * Accepts a base64-encoded XDR TransactionEnvelope and returns a simulated
   * fee breakdown including:
   *  - inclusion fee (classic base fee in stroops)
   *  - resource fee (execution + state rent in stroops)
   *  - rent fee component in stroops
   *  - total fee in stroops and XLM
   *  - read/write ledger entry footprints
   *  - CPU instructions and memory bytes estimates
   */
  async estimateFee(request: FastifyRequest, reply: FastifyReply) {
    const parsed = estimateFeeBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid request body', details: parsed.error.format() });
    }

    const estimate = await paymentsService.estimateFee(parsed.data.xdrEnvelope);

    if (!estimate.success) {
      return reply.status(422).send({
        success: false,
        error: 'Simulation failed',
        details: estimate.error,
      });
    }

    return reply.send({ success: true, estimate });
  }

  async getReceipt(request: FastifyRequest, reply: FastifyReply) {
    if (!request.user) {
      throw new AuthenticationError('User not authenticated');
    }

    const { txHash } = request.params as { txHash: string };
    if (!txHash) {
      throw new ValidationError('Missing transaction hash parameter');
    }

    // The route accepts either a 64-hex transaction hash (optionally
    // 0x-prefixed, in any case) or a payment id. Normalize the hash form
    // through the shared validator; ids are passed through untouched so the
    // existing OR lookup keeps working.
    const normalizedTxHash = normalizeTransactionHash(txHash);

    const payment = await prisma.payment.findFirst({
      where: {
        OR: [
          { txHash: normalizedTxHash ?? txHash },
          { id: txHash },
        ],
      },
      include: {
        wallet: {
          include: {
            user: true,
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundError('Payment transaction not found');
    }

    if (payment.wallet.userId !== request.user.id) {
      throw new AuthorizationError('Unauthorized access to transaction receipt');
    }

    const { buffer, verificationHash } = await generateTransactionReceiptPdf({
      paymentId: payment.id,
      txHash: payment.txHash,
      fromAddress: payment.fromAddress,
      toWalletPublicKey: payment.wallet.publicKey,
      walletLabel: payment.wallet.label,
      amount: payment.amount.toString(),
      asset: payment.asset,
      assetIssuer: payment.assetIssuer,
      memo: payment.memo,
      receivedAt: payment.receivedAt,
      userEmail: payment.wallet.user.email,
    });

    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="receipt-${payment.txHash.slice(0, 12)}.pdf"`)
      .header('X-Receipt-Verification-Hash', verificationHash)
      .send(buffer);
  }

  /**
   * POST /payments/:id/receipt-link
   *
   * Mints a stateless HMAC-signed public receipt link scoped to one payment.
   * Only the payment's owner may issue a link for it.
   */
  async createReceiptLink(request: FastifyRequest, reply: FastifyReply) {
    if (!request.user) {
      throw new AuthenticationError('User not authenticated');
    }

    const { id } = request.params as { id?: string };
    if (!id || !id.trim()) {
      throw new ValidationError('Missing payment id parameter');
    }

    const payment = await prisma.payment.findFirst({
      where: { id: id.trim() },
      include: {
        wallet: {
          select: { userId: true },
        },
      },
    });

    if (!payment) {
      throw new NotFoundError('Payment not found');
    }

    if (payment.wallet.userId !== request.user.id) {
      throw new AuthorizationError('Unauthorized access to payment receipt');
    }

    const { token, expiresAt } = signReceiptToken(payment.id);
    const appUrl = env.APP_URL.replace(/\/+$/, '');

    return reply.send({
      success: true,
      token,
      receiptUrl: `${appUrl}/receipts/${token}`,
      expiresAt: expiresAt.toISOString(),
    });
  }

  /**
   * GET /payments/public-receipt/:token
   *
   * Unauthenticated by design: the signed token is the credential and scopes
   * access to exactly one payment. Returns only sanitized receipt fields.
   */
  async getPublicReceipt(request: FastifyRequest, reply: FastifyReply) {
    const { token } = request.params as { token?: string };
    const verification = verifyReceiptToken(token);

    if (!verification.valid) {
      if (verification.reason === 'expired') {
        throw new AppError(410, 'RECEIPT_TOKEN_EXPIRED', 'Receipt link has expired');
      }
      throw new ValidationError(
        'Invalid receipt token',
        undefined,
        'INVALID_RECEIPT_TOKEN',
      );
    }

    const payment = await prismaRead.payment.findFirst({
      where: { id: verification.paymentId },
      select: {
        id: true,
        txHash: true,
        fromAddress: true,
        amount: true,
        asset: true,
        assetIssuer: true,
        memo: true,
        receivedAt: true,
      },
    });

    if (!payment) {
      throw new NotFoundError('Receipt not found');
    }

    return reply.send({
      success: true,
      receipt: toPublicReceipt(payment),
    });
  }
}

export const paymentsController = new PaymentsController();
