/**
 * Workspace-scoped API key CRUD service (#1085).
 *
 * Keys use the `sa_live_` prefix (Stellar Alerts live) + 32 random bytes
 * base64url-encoded.  Only the SHA-256 hash is persisted so a compromised
 * database cannot recover usable secrets.  The raw key is returned exactly
 * once at creation time and never stored or retrievable again.
 */
import crypto from 'crypto';
import { prisma } from '../../lib/prisma';
import {
  scopeNamesFromMask,
  type ScopeName,
  type ScopeBitmask,
} from '../auth/api-key-rbac';

// ── Key generation ────────────────────────────────────────────────────────────

const SA_KEY_PREFIX = 'sa_live_';

/**
 * Generates a new Stellar Alerts API key with an `sa_live_` prefix.
 * Returns the raw key (shown once), its SHA-256 hash (stored), and a 16-char
 * display prefix for masked listings.
 */
export function generateSaApiKey(): { key: string; hash: string; prefix: string } {
  const secret = crypto.randomBytes(32).toString('base64url');
  const key = `${SA_KEY_PREFIX}${secret}`;
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  const prefix = key.slice(0, 16); // "sa_live_8f92c3d4"
  return { key, hash, prefix };
}

/**
 * Returns the SHA-256 hash of a raw API key for verification lookups.
 */
export function hashSaApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ApiKeyDTO {
  id: string;
  name: string;
  prefix: string;
  scopes: ScopeName[];
  scopesMask: number;
  workspaceId: string;
  userId: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreateApiKeyInput {
  workspaceId: string;
  userId: string;
  name: string;
  scopes: ScopeName[];
  expiresAt?: Date;
}

export interface CreateApiKeyResult extends ApiKeyDTO {
  /** Raw secret — returned exactly once, never stored. */
  key: string;
}

export interface VerifiedApiKeyContext {
  userId: string;
  workspaceId: string;
  scopesMask: number;
  scopes: ScopeName[];
  keyId: string;
}

// ── Service ───────────────────────────────────────────────────────────────────

export class ApiKeysService {
  /**
   * List all non-deleted API keys for a workspace, excluding the keyHash.
   */
  async listKeys(workspaceId: string): Promise<ApiKeyDTO[]> {
    const rows = await prisma.apiKey.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map(this.toDTO);
  }

  /**
   * Create a new API key for a workspace member.
   * Returns the ApiKeyDTO plus the plaintext key (shown once only).
   */
  async createKey(input: CreateApiKeyInput): Promise<CreateApiKeyResult> {
    const { key, hash, prefix } = generateSaApiKey();

    // Build scopes bitmask
    const { buildMask } = await import('../auth/api-key-rbac');
    const scopesMask: ScopeBitmask = buildMask(input.scopes);

    const row = await prisma.apiKey.create({
      data: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        name: input.name.trim(),
        keyHash: hash,
        prefix,
        scopes: scopesMask,
        expiresAt: input.expiresAt ?? null,
      },
    });

    return { ...this.toDTO(row), key };
  }

  /**
   * Revoke a key by setting revokedAt = now().
   * No-ops if already revoked.  Returns the updated DTO.
   */
  async revokeKey(keyId: string, workspaceId: string): Promise<ApiKeyDTO> {
    const row = await prisma.apiKey.findFirst({
      where: { id: keyId, workspaceId },
    });

    if (!row) {
      throw new Error('API key not found');
    }

    if (row.revokedAt) {
      return this.toDTO(row);
    }

    const updated = await prisma.apiKey.update({
      where: { id: keyId },
      data: { revokedAt: new Date() },
    });

    return this.toDTO(updated);
  }

  /**
   * Verify a raw API key presented in an Authorization header.
   * Throws descriptive errors for invalid, revoked, or expired keys.
   * On success, fires-and-forgets a lastUsedAt update.
   */
  async verifyApiKey(rawKey: string): Promise<VerifiedApiKeyContext> {
    if (!rawKey.startsWith(SA_KEY_PREFIX)) {
      throw new Error('Invalid API key format');
    }

    const keyHash = hashSaApiKey(rawKey);
    const row = await prisma.apiKey.findUnique({ where: { keyHash } });

    if (!row) {
      throw new Error('API key not found or invalid');
    }

    if (row.revokedAt) {
      throw new Error('API key has been revoked');
    }

    if (row.expiresAt && row.expiresAt < new Date()) {
      throw new Error('API key has expired');
    }

    // Fire-and-forget lastUsedAt update — do not block the request.
    prisma.apiKey
      .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
      .catch(() => { /* silent */ });

    return {
      userId: row.userId,
      workspaceId: row.workspaceId,
      scopesMask: row.scopes,
      scopes: scopeNamesFromMask(row.scopes),
      keyId: row.id,
    };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private toDTO(row: {
    id: string;
    name: string;
    prefix: string;
    scopes: number;
    workspaceId: string;
    userId: string;
    expiresAt: Date | null;
    lastUsedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }): ApiKeyDTO {
    return {
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      scopes: scopeNamesFromMask(row.scopes),
      scopesMask: row.scopes,
      workspaceId: row.workspaceId,
      userId: row.userId,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

export const apiKeysService = new ApiKeysService();
