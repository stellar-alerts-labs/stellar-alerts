'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { AddressTruncate } from '@/components/common/AddressTruncate';
import { useFreighterWallet } from '@/lib/hooks/useFreighterWallet';
import { looksLikeStellarPublicKey } from '@/lib/wallet/strkey';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001';

export function WatcherForm({
  onWalletAdded,
  isStreamConnected,
}: {
  onWalletAdded?: () => void;
  isStreamConnected?: boolean;
}) {
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { data: session } = useSession();
  const freighter = useFreighterWallet();

  const addressLooksValid = address.trim().length === 0 || looksLikeStellarPublicKey(address);

  const handleConnectFreighter = async () => {
    setStatus(null);
    const publicKey = await freighter.connect();
    if (publicKey) {
      setAddress(publicKey);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!looksLikeStellarPublicKey(address)) {
      setStatus({
        ok: false,
        text: 'Error: Not a valid Stellar public key (must be 56 characters, starting with G).',
      });
      return;
    }

    const accessToken = (session as (typeof session & { accessToken?: string }) | null)?.accessToken;
    if (!accessToken) {
      setStatus({ ok: false, text: 'Error: You must be logged in.' });
      return;
    }

    setIsSubmitting(true);
    setStatus(null);

    try {
      const res = await fetch(`${API_BASE_URL}/wallets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          publicKey: address.trim(),
          label: label.trim() || 'Watched Wallet',
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setStatus({ ok: true, text: 'Wallet added — live monitoring started!' });
        setAddress('');
        setLabel('');
        freighter.reset();
        if (onWalletAdded) onWalletAdded();
      } else {
        setStatus({ ok: false, text: `Error: ${data.error || 'Failed to add wallet'}` });
      }
    } catch (e) {
      console.error(e);
      setStatus({ ok: false, text: 'Network error occurred. Please check API connection.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 w-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">Add Watch-Only Wallet</h2>
        {isStreamConnected !== undefined && (
          <span
            data-testid="stream-connection-status"
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
              isStreamConnected
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                : 'bg-white/5 border-white/10 text-gray-400'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isStreamConnected ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500'
              }`}
            />
            {isStreamConnected ? 'Live' : 'Connecting'}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={handleConnectFreighter}
        disabled={freighter.connectionState === 'connecting'}
        data-testid="connect-freighter-button"
        className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 hover:border-cyan-500/40 disabled:opacity-50 disabled:cursor-not-allowed text-gray-100 font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2"
      >
        <svg className="w-4 h-4 text-cyan-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
        {freighter.connectionState === 'connecting' ? 'Connecting Freighter…' : 'Import from Freighter Wallet'}
      </button>

      {freighter.connectionState === 'connected' && freighter.publicKey && (
        <div
          data-testid="freighter-connection-status"
          className="text-xs rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1"
        >
          <p className="font-semibold text-emerald-300">
            Connected: <AddressTruncate value={freighter.publicKey} />
          </p>
          {freighter.network && <p className="text-gray-400">Network: {freighter.network}</p>}
          {freighter.isFunded ? (
            freighter.balances.length > 0 ? (
              <ul className="text-gray-300 font-mono">
                {freighter.balances.map((b) => (
                  <li key={`${b.assetCode}-${b.assetIssuer ?? 'native'}`}>
                    {b.balance} {b.assetCode}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-gray-400">No balances detected.</p>
            )
          ) : (
            <p className="text-amber-400">Account not yet funded on this network.</p>
          )}
        </div>
      )}

      {freighter.connectionState === 'error' && freighter.errorMessage && (
        <p data-testid="freighter-error" className="text-xs text-red-400">
          {freighter.errorMessage}
        </p>
      )}

      <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest text-gray-500">
        <span className="flex-1 h-px bg-white/10" />
        or paste public key
        <span className="flex-1 h-px bg-white/10" />
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="address" className="text-xs font-semibold text-gray-300">
            Stellar Public Key
          </label>
          <input
            id="address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="G... (56 characters)"
            className={`w-full px-3.5 py-2.5 rounded-xl bg-[#0a0a12] border text-white placeholder-gray-500 font-mono text-xs focus:outline-none transition-colors ${
              !addressLooksValid
                ? 'border-red-500/70 focus:border-red-400'
                : 'border-white/10 focus:border-cyan-500/60'
            }`}
            required
          />
          {!addressLooksValid && (
            <p className="text-xs text-red-400">
              Must be 56 characters, starting with &quot;G&quot;.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="wallet-label" className="text-xs font-semibold text-gray-300">
            Nickname <span className="text-gray-500 font-normal">(optional)</span>
          </label>
          <input
            id="wallet-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Client Invoices, Main Wallet"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0a0a12] border border-white/10 text-white placeholder-gray-500 text-xs focus:outline-none focus:border-cyan-500/60 transition-colors"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-sm shadow-[0_0_24px_rgba(6,182,212,0.25)] transition-all cursor-pointer disabled:opacity-50"
      >
        {isSubmitting ? 'Adding Wallet…' : 'Watch Address'}
      </button>

      {status && (
        <p
          role="status"
          className={`text-xs rounded-xl px-3 py-2 border ${
            status.ok
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-red-500/10 border-red-500/25 text-red-300'
          }`}
        >
          {status.text}
        </p>
      )}
    </form>
  );
}
