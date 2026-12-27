/**
 * Integration tests for workspace-scoped API key management (#1085).
 *
 * Tests:
 * 1. Creating a key returns the plaintext secret exactly once.
 * 2. Revoking a key sets revokedAt.
 * 3. A revoked key fails authentication via verifyApiKey().
 * 4. An expired key fails authentication.
 * 5. A valid key passes authentication and returns context.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { apiKeysService, generateSaApiKey, hashSaApiKey } from '../api-keys.service';

// ── Prisma mock ────────────────────────────────────────────────────────────

const mockApiKey = {
  id: 'key-001',
  workspaceId: 'ws-001',
  userId: 'user-001',
  name: 'CI Deploy Key',
  keyHash: 'mock-hash',
  prefix: 'sa_live_8f92c3d4',
  scopes: 1, // wallets:read bit
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
};

vi.mock('../../../lib/prisma', () => ({
  prisma: {
    apiKey: {
      findMany: vi.fn(async ({ where }: { where: { workspaceId: string } }) => {
        if (where.workspaceId === 'ws-001') return [mockApiKey];
        return [];
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        ...mockApiKey,
        id: 'key-new',
        name: data.name as string,
        keyHash: data.keyHash as string,
        prefix: data.prefix as string,
        scopes: (data.scopes as number) ?? 0,
        expiresAt: (data.expiresAt as Date) ?? null,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: new Date(),
      })),
      findFirst: vi.fn(async ({ where }: { where: { id: string; workspaceId: string } }) => {
        if (where.id === 'key-001' && where.workspaceId === 'ws-001') return mockApiKey;
        if (where.id === 'revoked-key') {
          return { ...mockApiKey, id: 'revoked-key', revokedAt: new Date() };
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
        ...mockApiKey,
        id: where.id,
        ...data,
      })),
      findUnique: vi.fn(async ({ where }: { where: { keyHash: string } }) => {
        if (where.keyHash === mockApiKey.keyHash) return mockApiKey;
        if (where.keyHash === 'revoked-hash') {
          return { ...mockApiKey, id: 'revoked-key', revokedAt: new Date() };
        }
        if (where.keyHash === 'expired-hash') {
          return {
            ...mockApiKey,
            id: 'expired-key',
            expiresAt: new Date('2020-01-01T00:00:00Z'),
          };
        }
        return null;
      }),
    },
  },
}));

// ── Tests ──────────────────────────────────────────────────────────────────

describe('generateSaApiKey', () => {
  it('generates a key with sa_live_ prefix', () => {
    const { key, hash, prefix } = generateSaApiKey();
    expect(key).toMatch(/^sa_live_/);
    expect(hash).toHaveLength(64); // SHA-256 hex
    expect(prefix).toHaveLength(16);
    expect(prefix).toBe(key.slice(0, 16));
  });

  it('generates unique keys on each call', () => {
    const a = generateSaApiKey();
    const b = generateSaApiKey();
    expect(a.key).not.toBe(b.key);
    expect(a.hash).not.toBe(b.hash);
  });
});

describe('hashSaApiKey', () => {
  it('is deterministic', () => {
    const key = 'sa_live_testkey123';
    expect(hashSaApiKey(key)).toBe(hashSaApiKey(key));
  });

  it('produces 64-char hex output', () => {
    expect(hashSaApiKey('sa_live_foo')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('ApiKeysService.listKeys', () => {
  it('returns DTOs without keyHash for a known workspace', async () => {
    const keys = await apiKeysService.listKeys('ws-001');
    expect(keys).toHaveLength(1);
    expect(keys[0].id).toBe('key-001');
    expect(keys[0].prefix).toBe('sa_live_8f92c3d4');
    expect((keys[0] as Record<string, unknown>).keyHash).toBeUndefined();
  });

  it('returns empty array for unknown workspace', async () => {
    const keys = await apiKeysService.listKeys('ws-unknown');
    expect(keys).toHaveLength(0);
  });
});

describe('ApiKeysService.createKey', () => {
  it('returns the plaintext key exactly once along with the DTO', async () => {
    const result = await apiKeysService.createKey({
      workspaceId: 'ws-001',
      userId: 'user-001',
      name: 'My Test Key',
      scopes: ['wallets:read'],
    });

    // The raw key is present in the creation result
    expect(result.key).toBeDefined();
    expect(result.key).toMatch(/^sa_live_/);

    // DTO fields are present
    expect(result.name).toBe('My Test Key');
    expect(result.prefix).toMatch(/^sa_live_/);
    expect(result.scopes).toContain('wallets:read');

    // keyHash is NOT exposed in the DTO
    expect((result as Record<string, unknown>).keyHash).toBeUndefined();
  });

  it('key in result is different from prefix (prefix is truncated)', async () => {
    const result = await apiKeysService.createKey({
      workspaceId: 'ws-001',
      userId: 'user-001',
      name: 'Key',
      scopes: [],
    });
    expect(result.key.length).toBeGreaterThan(result.prefix.length);
    expect(result.key.startsWith(result.prefix)).toBe(true);
  });
});

describe('ApiKeysService.revokeKey', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('sets revokedAt on a live key', async () => {
    const { prisma } = await import('../../../lib/prisma');
    // Reset findFirst to return a non-revoked key
    vi.mocked(prisma.apiKey.findFirst).mockResolvedValueOnce(mockApiKey);
    vi.mocked(prisma.apiKey.update).mockResolvedValueOnce({
      ...mockApiKey,
      revokedAt: new Date(),
    });

    const result = await apiKeysService.revokeKey('key-001', 'ws-001');
    expect(result.revokedAt).not.toBeNull();
    expect(prisma.apiKey.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'key-001' },
        data: expect.objectContaining({ revokedAt: expect.any(Date) }),
      }),
    );
  });

  it('throws for a key not belonging to the workspace', async () => {
    const { prisma } = await import('../../../lib/prisma');
    vi.mocked(prisma.apiKey.findFirst).mockResolvedValueOnce(null);

    await expect(apiKeysService.revokeKey('ghost-key', 'ws-001')).rejects.toThrow(
      'API key not found',
    );
  });

  it('is idempotent — already-revoked key returns without calling update', async () => {
    const { prisma } = await import('../../../lib/prisma');
    vi.mocked(prisma.apiKey.findFirst).mockResolvedValueOnce({
      ...mockApiKey,
      revokedAt: new Date('2026-11-01'),
    });

    const result = await apiKeysService.revokeKey('key-001', 'ws-001');
    expect(result.revokedAt).not.toBeNull();
    expect(prisma.apiKey.update).not.toHaveBeenCalled();
  });
});

describe('ApiKeysService.verifyApiKey — revoked key fails authentication', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('rejects a key that starts with a non-sa_live_ prefix', async () => {
    await expect(apiKeysService.verifyApiKey('sk_live_somekey')).rejects.toThrow(
      'Invalid API key format',
    );
  });

  it('rejects a key with no matching DB record', async () => {
    const { prisma } = await import('../../../lib/prisma');
    vi.mocked(prisma.apiKey.findUnique).mockResolvedValueOnce(null);

    await expect(
      apiKeysService.verifyApiKey('sa_live_unknownkey'),
    ).rejects.toThrow('API key not found or invalid');
  });

  it('rejects a revoked key — revoked workspace API keys immediately fail authentication', async () => {
    const { prisma } = await import('../../../lib/prisma');
    vi.mocked(prisma.apiKey.findUnique).mockResolvedValueOnce({
      ...mockApiKey,
      revokedAt: new Date('2026-12-10T00:00:00Z'),
    });

    await expect(
      apiKeysService.verifyApiKey('sa_live_revokedkey'),
    ).rejects.toThrow('API key has been revoked');
  });

  it('rejects an expired key', async () => {
    const { prisma } = await import('../../../lib/prisma');
    vi.mocked(prisma.apiKey.findUnique).mockResolvedValueOnce({
      ...mockApiKey,
      expiresAt: new Date('2020-01-01T00:00:00Z'),
      revokedAt: null,
    });

    await expect(
      apiKeysService.verifyApiKey('sa_live_expiredkey'),
    ).rejects.toThrow('API key has expired');
  });

  it('returns context for a valid, non-revoked, non-expired key', async () => {
    const { prisma } = await import('../../../lib/prisma');
    vi.mocked(prisma.apiKey.findUnique).mockResolvedValueOnce({
      ...mockApiKey,
      revokedAt: null,
      expiresAt: null,
    });
    // update (lastUsedAt fire-and-forget) should not throw
    vi.mocked(prisma.apiKey.update).mockResolvedValueOnce({ ...mockApiKey });

    const ctx = await apiKeysService.verifyApiKey('sa_live_validkey');
    expect(ctx.userId).toBe('user-001');
    expect(ctx.workspaceId).toBe('ws-001');
    expect(ctx.keyId).toBe('key-001');
    expect(Array.isArray(ctx.scopes)).toBe(true);
  });
});
