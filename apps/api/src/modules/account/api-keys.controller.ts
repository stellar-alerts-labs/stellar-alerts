/**
 * API key management controller (#1085).
 *
 * Permission model:
 *  - GET  /workspaces/:workspaceId/api-keys        requires api_keys:read
 *  - POST /workspaces/:workspaceId/api-keys        requires api_keys:manage
 *  - DEL  /workspaces/:workspaceId/api-keys/:keyId requires api_keys:manage
 *
 * Role → permission resolution is handled by workspace-permissions.ts.
 * Viewers can list keys but cannot create or revoke them.
 */
import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../../lib/prisma';
import { apiKeysService } from './api-keys.service';
import {
  resolveWorkspacePermissions,
  type MembershipRole,
  type WorkspacePermission,
} from '../workspaces/workspace-permissions';
import { buildMask } from '../auth/api-key-rbac';
import type { ScopeName } from '../auth/api-key-rbac';

// ── Helper ────────────────────────────────────────────────────────────────────

async function resolvePermissions(
  userId: string,
  workspaceId: string,
): Promise<WorkspacePermission[]> {
  const member = await prisma.workspaceMember.findFirst({
    where: { userId, workspaceId },
  });
  if (!member) return [];

  // WorkspaceRole enum values are uppercase in Prisma but lowercase in the
  // permissions helper — normalise to lowercase.
  const role = member.role.toLowerCase() as MembershipRole;

  // Derive granted experiences from workspace type — fetch workspace type.
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true },
  });
  if (!workspace) return [];

  // Always grant developer experience for api-key routes.
  return resolveWorkspacePermissions(role, ['developer']);
}

function hasPermission(perms: WorkspacePermission[], perm: WorkspacePermission): boolean {
  return perms.includes(perm);
}

// ── Controller ────────────────────────────────────────────────────────────────

export class ApiKeysController {
  /**
   * GET /workspaces/:workspaceId/api-keys
   * Lists all API keys for the workspace.  Requires api_keys:read.
   */
  async listKeys(
    request: FastifyRequest<{ Params: { workspaceId: string } }>,
    reply: FastifyReply,
  ) {
    if (!request.user) {
      return reply.status(401).send({ error: 'Unauthorized', code: 'AUTH_REQUIRED' });
    }

    const { workspaceId } = request.params;
    const perms = await resolvePermissions(request.user.id, workspaceId);

    if (!hasPermission(perms, 'api_keys:read')) {
      return reply.status(403).send({
        error: 'Forbidden',
        code: 'INSUFFICIENT_PERMISSIONS',
        message: 'You do not have permission to view API keys for this workspace.',
      });
    }

    const keys = await apiKeysService.listKeys(workspaceId);
    return reply.status(200).send({ success: true, keys });
  }

  /**
   * POST /workspaces/:workspaceId/api-keys
   * Creates a new API key.  Returns the plaintext key once.  Requires api_keys:manage.
   */
  async createKey(
    request: FastifyRequest<{
      Params: { workspaceId: string };
      Body: { name: string; scopes?: ScopeName[]; expiresAt?: string };
    }>,
    reply: FastifyReply,
  ) {
    if (!request.user) {
      return reply.status(401).send({ error: 'Unauthorized', code: 'AUTH_REQUIRED' });
    }

    const { workspaceId } = request.params;
    const perms = await resolvePermissions(request.user.id, workspaceId);

    if (!hasPermission(perms, 'api_keys:manage')) {
      return reply.status(403).send({
        error: 'Forbidden',
        code: 'INSUFFICIENT_PERMISSIONS',
        message:
          'Only workspace owners, administrators, and members can create API keys. Viewers have read-only access.',
      });
    }

    const body = request.body as {
      name?: unknown;
      scopes?: unknown;
      expiresAt?: unknown;
    };

    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'API key name is required.',
      });
    }

    const scopes: ScopeName[] = Array.isArray(body.scopes) ? (body.scopes as ScopeName[]) : [];
    const expiresAt = body.expiresAt ? new Date(body.expiresAt as string) : undefined;

    if (expiresAt && isNaN(expiresAt.getTime())) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Invalid expiresAt date.',
      });
    }

    const result = await apiKeysService.createKey({
      workspaceId,
      userId: request.user.id,
      name: body.name as string,
      scopes,
      expiresAt,
    });

    return reply.status(201).send({ success: true, apiKey: result });
  }

  /**
   * DELETE /workspaces/:workspaceId/api-keys/:keyId
   * Revokes an API key (sets revokedAt). Requires api_keys:manage.
   */
  async revokeKey(
    request: FastifyRequest<{
      Params: { workspaceId: string; keyId: string };
    }>,
    reply: FastifyReply,
  ) {
    if (!request.user) {
      return reply.status(401).send({ error: 'Unauthorized', code: 'AUTH_REQUIRED' });
    }

    const { workspaceId, keyId } = request.params;
    const perms = await resolvePermissions(request.user.id, workspaceId);

    if (!hasPermission(perms, 'api_keys:manage')) {
      return reply.status(403).send({
        error: 'Forbidden',
        code: 'INSUFFICIENT_PERMISSIONS',
        message:
          'Only workspace owners, administrators, and members can revoke API keys. Viewers have read-only access.',
      });
    }

    try {
      const revoked = await apiKeysService.revokeKey(keyId, workspaceId);
      return reply.status(200).send({ success: true, apiKey: revoked });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'API key not found') {
        return reply.status(404).send({ error: 'Not Found', message: msg });
      }
      throw err;
    }
  }
}

export const apiKeysController = new ApiKeysController();
