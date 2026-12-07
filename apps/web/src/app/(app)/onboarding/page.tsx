'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { WalletDTO } from '@stellar-alerts/shared';
import { WatcherForm } from '@/components/WatcherForm';
import { WalletList } from '@/components/dashboard';
import { TelegramConnectCard } from '@/components/settings/TelegramConnectCard';
import { useBatchReader } from '@/lib/hooks/useBatchReader';
import { useWorkspaceMode } from '@/lib/workspace-mode';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3001';

export default function OnboardingPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const batchReader = useBatchReader();
  const { activeWorkspace, displayName, updateProfile } = useWorkspaceMode();

  const [nameInput, setNameInput] = useState(displayName ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [wallets, setWallets] = useState<WalletDTO[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);

  useEffect(() => {
    if (displayName && !nameInput) {
      setNameInput(displayName);
    }
  }, [displayName, nameInput]);

  const fetchWallets = useCallback(async () => {
    if (!session?.accessToken) return;
    try {
      const data = await batchReader.fetchUserPortfolioBatched(undefined);
      setWallets(data.wallets);
      setSelectedWalletId((current) => current ?? data.wallets[0]?.id ?? null);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Unauthorized')) {
        void signOut({ callbackUrl: '/auth/signin' });
        return;
      }
      console.warn('Failed to fetch wallets:', err);
    }
  }, [session?.accessToken, batchReader]);

  useEffect(() => {
    if (session?.accessToken) void fetchWallets();
  }, [session?.accessToken, fetchWallets]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const ok = await updateProfile({ displayName: nameInput.trim() || null });
    setSavingProfile(false);
    if (ok) setProfileSaved(true);
  };

  const handleFinishSetup = async () => {
    setSavingProfile(true);
    await updateProfile({
      ...(nameInput.trim() ? { displayName: nameInput.trim() } : {}),
      completeOnboarding: true,
    });
    setSavingProfile(false);
    router.push('/dashboard');
  };

  const handleRemoveWallet = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/wallets/${id}`, {
        method: 'DELETE',
        headers: { Authorization: session?.accessToken ? `Bearer ${session.accessToken}` : '' },
      });
      if (res.ok) {
        if (selectedWalletId === id) setSelectedWalletId(null);
        batchReader.invalidateAll();
        void fetchWallets();
      }
    } catch (err) {
      console.error('Failed to remove wallet:', err);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold mb-3">
            {activeWorkspace.name} · Quick Setup
          </div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">
            Set Up Your Payment Alerts
          </h1>
          <p className="text-gray-400 text-sm mt-1 max-w-xl">
            Two quick steps to start receiving instant notifications and clean receipts whenever a Stellar payment lands.
          </p>
        </div>

        <button
          type="button"
          onClick={handleFinishSetup}
          disabled={savingProfile}
          data-testid="finish-onboarding-btn"
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs shadow-lg transition-all cursor-pointer shrink-0 disabled:opacity-50"
        >
          Finish Setup &amp; Open Dashboard →
        </button>
      </div>

      {/* Step 1: Display Name */}
      <section className="rounded-3xl border border-white/10 bg-[#0c0c14]/80 backdrop-blur-md p-6 sm:p-7 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center border border-cyan-500/30">
            1
          </span>
          <div>
            <h2 className="text-base font-bold text-white">Your Name (Optional)</h2>
            <p className="text-xs text-gray-400">Used to personalize your workspace and payment receipts.</p>
          </div>
        </div>

        <form onSubmit={handleSaveName} className="flex flex-col sm:flex-row gap-3 max-w-lg">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              setProfileSaved(false);
            }}
            placeholder="e.g. Alex Rivera"
            className="flex-1 px-4 py-2.5 rounded-xl bg-[#0f0f1a] border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/60 text-sm"
          />
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            {profileSaved ? 'Saved ✓' : 'Save Name'}
          </button>
        </form>
      </section>

      {/* Step 2: Add First Wallet + 1-Click Telegram Connect */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center border border-cyan-500/30">
            2
          </span>
          <div>
            <h2 className="text-base font-bold text-white">Connect a Wallet &amp; Telegram Alerts</h2>
            <p className="text-xs text-gray-400">
              Add a watch-only public key (<code className="text-cyan-300 font-mono">G...</code>) and link Telegram in one click.
            </p>
          </div>
        </div>

        <div id="add-wallet-section" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#0c0c14]/80 backdrop-blur-md rounded-3xl border border-white/10 p-6 shadow-2xl">
              <h3 className="text-sm font-bold text-white mb-4">Add Watch-Only Wallet</h3>
              <WatcherForm
                onWalletAdded={() => {
                  batchReader.invalidateAll();
                  void fetchWallets();
                }}
              />
            </div>

            <TelegramConnectCard />
          </div>

          <div className="lg:col-span-7">
            <WalletList
              wallets={wallets}
              selectedWalletId={selectedWalletId}
              onSelectWallet={(id) => setSelectedWalletId(id)}
              onRemoveWallet={handleRemoveWallet}
              onOpenAddModal={() => {
                const el = document.getElementById('add-wallet-section');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
