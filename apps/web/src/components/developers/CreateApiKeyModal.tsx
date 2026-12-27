'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ApiKeyScope =
  | 'wallets:read'
  | 'wallets:write'
  | 'alerts:write'
  | 'webhooks:admin';

export interface CreatedApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  scopesMask: number;
  workspaceId: string;
  userId: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  /** Raw secret — present only immediately after creation. */
  key: string;
}

export interface CreateApiKeyModalProps {
  workspaceId: string;
  apiBaseUrl?: string;
  onClose: () => void;
  onCreated: (apiKey: Omit<CreatedApiKey, 'key'>) => void;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const ALL_SCOPES: { value: ApiKeyScope; label: string; description: string }[] = [
  { value: 'wallets:read', label: 'Wallets (read)', description: 'Read wallet list and ingestion status.' },
  { value: 'wallets:write', label: 'Wallets (write)', description: 'Create, update, and delete wallets.' },
  { value: 'alerts:write', label: 'Alert rules (write)', description: 'Create, update, toggle, and delete alert rules.' },
  { value: 'webhooks:admin', label: 'Webhooks (admin)', description: 'Full administration of webhooks.' },
];

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('sessionToken');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function copyText(text: string): Promise<void> {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

export const CreateApiKeyModal: React.FC<CreateApiKeyModalProps> = ({
  workspaceId,
  apiBaseUrl = 'http://localhost:3001',
  onClose,
  onCreated,
}) => {
  // Form state
  const [name, setName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<Set<ApiKeyScope>>(new Set(['wallets:read']));
  const [expiresAt, setExpiresAt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // One-time secret panel
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  const toggleScope = (scope: ApiKeyScope) => {
    setSelectedScopes((prev) => {
      const next = new Set(prev);
      if (next.has(scope)) {
        next.delete(scope);
      } else {
        next.add(scope);
      }
      return next;
    });
  };

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setIsSubmitting(true);

      try {
        const body: Record<string, unknown> = {
          name: name.trim(),
          scopes: Array.from(selectedScopes),
        };
        if (expiresAt) body.expiresAt = new Date(expiresAt).toISOString();

        const res = await fetch(`${apiBaseUrl}/workspaces/${workspaceId}/api-keys`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(body),
        });

        const data = await res.json();

        if (!res.ok) {
          setError(data.message ?? data.error ?? 'Failed to create API key.');
          return;
        }

        setCreatedKey(data.apiKey as CreatedApiKey);
      } catch {
        setError('Network error — could not reach the API.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [name, selectedScopes, expiresAt, workspaceId, apiBaseUrl],
  );

  const handleCopyKey = useCallback(async () => {
    if (!createdKey) return;
    await copyText(createdKey.key);
    setCopied(true);
    if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
  }, [createdKey]);

  const handleDone = useCallback(() => {
    if (createdKey) {
      // Strip the plaintext key before surfacing to parent
      const { key: _key, ...dto } = createdKey;
      onCreated(dto);
    }
    onClose();
  }, [createdKey, onCreated, onClose]);

  // ── One-time secret panel ─────────────────────────────────────────────────
  if (createdKey) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="API Key Created"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      >
        <div className="w-full max-w-lg rounded-xl bg-slate-900 border border-slate-700 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
            <h2 className="text-lg font-semibold text-white">API Key Created</h2>
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              Success
            </span>
          </div>

          <div className="px-6 py-5 space-y-5">
            {/* Warning banner */}
            <div
              role="alert"
              className="flex gap-3 rounded-lg bg-amber-500/10 border border-amber-500/30 px-4 py-3"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-5 h-5 flex-shrink-0 text-amber-400 mt-0.5"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                />
              </svg>
              <p className="text-sm text-amber-300">
                <span className="font-semibold">This secret will not be shown again.</span> Copy it now
                and store it securely. If you lose it, you will need to revoke this key and create a new one.
              </p>
            </div>

            {/* Key display */}
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">
                Your new API key
              </p>
              <div
                data-testid="secret-key-display"
                className="flex items-center gap-2 rounded-lg bg-slate-800 border border-slate-600 px-3 py-2.5"
              >
                <code className="flex-1 text-sm font-mono text-cyan-300 break-all select-all">
                  {createdKey.key}
                </code>
                <button
                  type="button"
                  onClick={handleCopyKey}
                  aria-label={copied ? 'Copied!' : 'Copy API key'}
                  title={copied ? 'Copied!' : 'Copy API key'}
                  className={[
                    'flex-shrink-0 p-1.5 rounded-md transition-colors',
                    copied
                      ? 'text-emerald-400 bg-emerald-500/10'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700',
                  ].join(' ')}
                >
                  {copied ? (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                  )}
                </button>
              </div>
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="sr-only"
              >
                {copied ? 'API key copied to clipboard.' : ''}
              </p>
            </div>

            {/* Key metadata */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div>
                <dt className="text-slate-500">Name</dt>
                <dd className="text-slate-200 font-medium">{createdKey.name}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Prefix</dt>
                <dd className="font-mono text-slate-300">{createdKey.prefix}…</dd>
              </div>
              <div>
                <dt className="text-slate-500">Scopes</dt>
                <dd className="text-slate-300">{createdKey.scopes.join(', ') || 'none'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Expires</dt>
                <dd className="text-slate-300">
                  {createdKey.expiresAt
                    ? new Date(createdKey.expiresAt).toLocaleDateString()
                    : 'Never'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex justify-end px-6 py-4 border-t border-slate-700 gap-3">
            <button
              type="button"
              onClick={handleCopyKey}
              className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-medium transition-colors"
            >
              {copied ? '✓ Copied' : 'Copy key'}
            </button>
            <button
              data-testid="done-button"
              type="button"
              onClick={handleDone}
              className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Create form ────────────────────────────────────────────────────────────
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create API Key"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg rounded-xl bg-slate-900 border border-slate-700 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
          <h2 className="text-lg font-semibold text-white">Create API Key</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-200 transition-colors p-1 rounded"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="px-6 py-5 space-y-5">
            {/* Error */}
            {error && (
              <div
                role="alert"
                className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400"
              >
                {error}
              </div>
            )}

            {/* Name */}
            <div>
              <label htmlFor="api-key-name" className="block text-sm font-medium text-slate-300 mb-1.5">
                Key name <span aria-hidden="true" className="text-red-400">*</span>
              </label>
              <input
                id="api-key-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. CI Deploy, Monitoring Bot"
                required
                maxLength={80}
                className="w-full rounded-lg bg-slate-800 border border-slate-600 text-slate-200 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
              />
            </div>

            {/* Scopes */}
            <fieldset>
              <legend className="text-sm font-medium text-slate-300 mb-2">
                Permissions (scopes)
              </legend>
              <div className="space-y-2">
                {ALL_SCOPES.map(({ value, label, description }) => (
                  <label
                    key={value}
                    className="flex items-start gap-3 cursor-pointer group"
                  >
                    <input
                      type="checkbox"
                      checked={selectedScopes.has(value)}
                      onChange={() => toggleScope(value)}
                      value={value}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 text-cyan-500 focus:ring-cyan-500 cursor-pointer"
                    />
                    <span className="select-none">
                      <span className="text-sm font-medium text-slate-200">{label}</span>
                      <span className="block text-xs text-slate-500">{description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {/* Expiry */}
            <div>
              <label htmlFor="api-key-expires" className="block text-sm font-medium text-slate-300 mb-1.5">
                Expiration <span className="text-slate-500 font-normal">(optional)</span>
              </label>
              <input
                id="api-key-expires"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                min={new Date().toISOString().split('T')[0]}
                className="w-full rounded-lg bg-slate-800 border border-slate-600 text-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
              />
              <p className="mt-1 text-xs text-slate-500">Leave blank for a non-expiring key.</p>
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end px-6 py-4 border-t border-slate-700 gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition-colors border border-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className={[
                'px-4 py-2 rounded-lg text-sm font-semibold transition-colors',
                isSubmitting || !name.trim()
                  ? 'bg-slate-700 text-slate-500 cursor-not-allowed'
                  : 'bg-cyan-600 hover:bg-cyan-500 text-white',
              ].join(' ')}
            >
              {isSubmitting ? 'Creating…' : 'Create API Key'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateApiKeyModal;
