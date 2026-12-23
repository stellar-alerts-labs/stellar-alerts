import { FastifyInstance } from 'fastify';
import { authenticateHook } from '../../middleware/auth.middleware';
import { paymentsController } from './payments.controller';

export async function paymentsRoutes(app: FastifyInstance) {
  // Public signed receipt lookup (#1078). Unauthenticated by design: the
  // HMAC-signed token in the path is the credential and is scoped to one
  // payment. Registered before the protected routes so it never inherits the
  // session auth hook.
  app.get(
    '/payments/public-receipt/:token',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    paymentsController.getPublicReceipt.bind(paymentsController),
  );

  const auth = { preHandler: authenticateHook };

  app.get('/payments', auth, paymentsController.getPayments.bind(paymentsController));
  app.get('/payments/summary', auth, paymentsController.getPaymentsSummary.bind(paymentsController));

  /**
   * POST /payments/estimate-fee
   * Simulate a Soroban transaction and return fee breakdown + ledger footprints.
   * Body: { xdrEnvelope: string }  (base64-encoded XDR TransactionEnvelope)
   */
  app.post('/payments/estimate-fee', auth, paymentsController.estimateFee.bind(paymentsController));
  app.get('/payments/:txHash/receipt', auth, paymentsController.getReceipt.bind(paymentsController));
  app.post('/payments/:id/receipt-link', auth, paymentsController.createReceiptLink.bind(paymentsController));
}
