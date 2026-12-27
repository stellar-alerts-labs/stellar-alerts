'use client';

import React, { useEffect, useState, useCallback } from 'react';
import CreateApiKeyModal, {
  type CreatedApiKey,
} from '../../../../components/developers/CreateApiKeyModal';

// ── Types ──────────────────────────────────────────────────────────────────

type MembershipRole = 'owner' | 'administrator' | 'member' | 'viewer';

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  scopesMask: number;
  workspaceId: string;
  userId: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function getApiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
}

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('sessionToken');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatRelative(iso: string | null): string {
  if (!iso) return 'Never';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

// ── Page ───────────────────────────────────────────────────────────────────

/**
 * /developers/api-keys — Workspace-Scoped API Keys Console (#1085).
 *
 * Displays masked key prefix (sa_live_8f92...), creation date, expiry status,
 * and last-used timestamp. Disables Create and Revoke for viewers.
 *
 * TODO: derive workspaceId and role from workspace context once the
 * workspace provider is fully wired; currently reads from localStorage.
 */
export default function ApiKeysPage() {
  // TODO: replace with real workspace context / session
  const [workspaceId, setWorkspaceId] = useState('');
  const [role, setRole] = useState<MembershipRole>('owner');

  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('activeWorkspaceId') ?? '';
      if (stored) setWorkspaceId(stored);
      const storedRole = (localStorage.getItem('activeWorkspaceRole') ??
        'owner') as MembershipRole;
      setRole(storedRole);
    }
  }, []);

  // ── Fetch ──────────────────────────────────────────────────────────────

  const fetchKeys = useCallback(async () => {
    if (!workspaceId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/workspaces/${workspaceId}/api-keys`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? 'Failed to load API keys.');
        return;
      }
      const data = (await res.json()) as { keys: ApiKey[] };
      setKeys(data.keys ?? []);
    } catch {
      setError('Network error — could not reach the API.');
    } finally {
      setIsLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void fetchKeys();
  }, [fetchKeys]);

  // ── Revoke ─────────────────────────────────────────────────────────────

  const handleRevoke = useCallback(
    async (key: ApiKey) => {
      setRevokeError(null);
      const confirmed = window.confirm(
        `Revoke "${key.name}"?\n\nAny application using this key will immediately lose access.`,
      );
      if (!confirmed) return;

      setRevokingId(key.id);
      try {
        const res = await fetch(
          `${getApiBase()}/workspaces/${workspaceId}/api-keys/${key.id}`,
          { method: 'DELETE', headers: getAuthHeaders() },
        );
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { message?: string };
          setRevokeError(data.message ?? 'Failed to revoke API key.');
          return;
        }
        // Refresh the list to pick up revokedAt timestamp
        await fetchKeys();
      } catch {
        setRevokeError('Network error — could not revoke the key.');
      } finally {
        setRevokingId(null);
      }
    },
    [workspaceId, fetchKeys],
  );

  // ── After create ───────────────────────────────────────────────────────

  const handleKeyCreated = useCallback((newKey: Omit<CreatedApiKey, 'key'>) => {
    setKeys((prev) => [newKey as ApiKey, ...prev]);
  }, []);

  const canManage = role !== 'viewer';

  // ── Render ─────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 lg:p-10">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-white">API Keys</h1>
            <p className="mt-1 text-sm text-slate-400">
              Programmatic access to this workspace via long-lived API keys.
            </p>
            {role === 'viewer' && (
              <p className="mt-1 text-xs text-amber-400 flex items-center gap-1">
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                Viewers can inspect but not create or revoke keys.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!canManage}
            onClick={() => setShowCreateModal(true)}
            aria-disabled={!canManage}
            title={canManage ? 'Create a new API key' : 'Viewers cannot create API keys'}
            data-testid="create-key-button"
            className={[
              'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors',
              canManage
                ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700',
            ].join(' ')}
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Create API Key
          </button>
        </div>

        {/* Error banners */}
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400"
          >
            {error}
          </div>
        )}
        {revokeError && (
          <div
            role="alert"
            className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400"
          >
            {revokeError}
          </div>
        )}

        {/* No workspace */}
        {!workspaceId && !isLoading && (
          <div className="rounded-xl border border-slate-700 bg-slate-900 px-6 py-10 text-center">
            <p className="text-slate-400 text-sm">
              No active workspace found. Select a workspace to view its API keys.
            </p>
          </div>
        )}

        {/* Loading */}
        {isLoading && (
          <div className="text-center py-12" aria-label="Loading">
            <div className="inline-block w-6 h-6 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Empty state */}
        {!isLoading && workspaceId && keys.length === 0 && !error && (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 px-6 py-10 text-center">
            <svg
              className="mx-auto w-10 h-10 text-slate-600 mb-3"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z"
              />
            </svg>
            <p className="text-slate-400 text-sm mb-1">No API keys yet.</p>
            {canManage && (
              <p className="text-slate-500 text-xs">
                Create your first key to enable programmatic access.
              </p>
            )}
          </div>
        )}

        {/* Keys table */}
        {!isLoading && keys.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-700 bg-slate-900">
            <table className="w-full text-sm" aria-label="API keys">
              <thead>
                <tr className="border-b border-slate-700 bg-slate-800/50">
                  {['Name', 'Prefix', 'Scopes', 'Created', 'Expires', 'Last used', ''].map(
                    (h) => (
                      <th
                        key={h}
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider whitespace-nowrap last:text-right"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {keys.map((key) => {
                  const expired = isExpired(key.expiresAt);
                  const revoked = !!key.revokedAt;
                  const inactive = revoked || expired;

                  return (
                    <tr
                      key={key.id}
                      data-testid={`key-row-${key.id}`}
                      className={inactive ? 'opacity-60' : ''}
                    >
                      {/* Name */}
                      <td className="px-4 py-3">
                        <span className="font-medium text-slate-200">{key.name}</span>
                        {revoked && (
                          <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                            Revoked
                          </span>
                        )}
                      </td>

                      {/* Masked prefix */}
                      <td className="px-4 py-3 font-mono text-xs text-cyan-300">
                        {key.prefix}…
                      </td>

                      {/* Scopes */}
                      <td className="px-4 py-3">
                        {key.scopes.length === 0 ? (
                          <span className="text-slate-500 text-xs">none</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {key.scopes.map((s) => (
                              <span
                                key={s}
                                className="text-xs px-1.5 py-0.5 rounded-full bg-slate-700 text-slate-300 border border-slate-600"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Created */}
                      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
                        {formatDate(key.createdAt)}
                      </td>

                      {/* Expires */}
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {!key.expiresAt ? (
                          <span className="text-slate-500">Never</span>
                        ) : expired ? (
                          <span className="text-red-400 font-medium">
                            Expired {formatDate(key.expiresAt)}
                          </span>
                        ) : (
                          <span className="text-slate-300">{formatDate(key.expiresAt)}</span>
                        )}
                      </td>

                      {/* Last used */}
                      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
                        {formatRelative(key.lastUsedAt)}
                      </td>

                      {/* Revoke */}
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={!canManage || revoked || revokingId === key.id}
                          onClick={() => handleRevoke(key)}
                          aria-disabled={!canManage || revoked}
                          data-testid={`revoke-btn-${key.id}`}
                          title={
                            !canManage
                              ? 'Viewers cannot revoke API keys'
                              : revoked
                              ? 'Already revoked'
                              : `Revoke "${key.name}"`
                          }
                          className={[
                            'text-xs px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap',
                            canManage && !revoked
                              ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30'
                              : 'bg-slate-800 text-slate-600 cursor-not-allowed border border-slate-700',
                          ].join(' ')}
                        >
                          {revokingId === key.id ? 'Revoking…' : 'Revoke'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create modal */}
      {showCreateModal && (
        <CreateApiKeyModal
          workspaceId={workspaceId}
          apiBaseUrl={getApiBase()}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleKeyCreated}
        />
      )}
    </div>
  );
}
