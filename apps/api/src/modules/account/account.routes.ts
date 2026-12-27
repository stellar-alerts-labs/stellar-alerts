import { FastifyInstance } from 'fastify';
import { authenticateHook } from '../../middleware/auth.middleware';
import { accountController } from './account.controller';
import { apiKeysController } from './api-keys.controller';

/**
 * Account lifecycle routes — all require authentication.
 *
 * GET    /account/export   — export all user data (JSON or ?format=csv)
 * DELETE /account          — permanently delete the account and all its data
 *
 * Workspace-scoped API key management (issue #1085):
 * GET    /workspaces/:workspaceId/api-keys           — list API keys (api_keys:read)
 * POST   /workspaces/:workspaceId/api-keys           — create API key (api_keys:manage)
 * DELETE /workspaces/:workspaceId/api-keys/:keyId    — revoke API key (api_keys:manage)
 */
export async function accountRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticateHook);

  // ── Account lifecycle ────────────────────────────────────────────────────
  app.get('/account/export', accountController.exportAccount.bind(accountController));
  app.delete('/account', accountController.deleteAccount.bind(accountController));

  // ── API key management (#1085) ───────────────────────────────────────────
  app.get(
    '/workspaces/:workspaceId/api-keys',
    apiKeysController.listKeys.bind(apiKeysController),
  );
  app.post(
    '/workspaces/:workspaceId/api-keys',
    apiKeysController.createKey.bind(apiKeysController),
  );
  app.delete(
    '/workspaces/:workspaceId/api-keys/:keyId',
    apiKeysController.revokeKey.bind(apiKeysController),
  );
}
