'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { DIDSignInButton } from '@/components/DIDSignInButton';
import {
  PUBLIC_WORKSPACE_TYPES,
  WORKSPACE_TYPES,
  useWorkspaceMode,
  type WorkspaceType,
} from '@/lib/workspace-mode';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3001';

const WORKSPACE_CARD_STYLES: Record<
  WorkspaceType,
  {
    cardBorder: string;
    iconBg: string;
    buttonClass: string;
    bulletColor: string;
  }
> = {
  personal: {
    cardBorder: 'hover:border-cyan-500/50',
    iconBg: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    buttonClass:
      'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-[0_0_25px_rgba(6,182,212,0.3)]',
    bulletColor: 'text-cyan-400',
  },
  business: {
    cardBorder: 'hover:border-emerald-500/50',
    iconBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    buttonClass:
      'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-[0_0_25px_rgba(16,185,129,0.3)]',
    bulletColor: 'text-emerald-400',
  },
  project: {
    cardBorder: 'hover:border-violet-500/50',
    iconBg: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    buttonClass:
      'bg-gradient-to-r from-violet-500 to-indigo-600 hover:from-violet-400 hover:to-indigo-500 text-white shadow-[0_0_25px_rgba(139,92,246,0.3)]',
    bulletColor: 'text-violet-400',
  },
};

function WorkspaceTypeIcon({ type }: { type: WorkspaceType }) {
  if (type === 'personal') {
    return (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
      </svg>
    );
  }
  if (type === 'business') {
    return (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    );
  }
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
    </svg>
  );
}

/** Public landing page presenting the 3 customer workspace types (Personal, Business, Project). */
export default function LandingPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { setPendingWorkspaceType } = useWorkspaceMode();

  const [selectedType, setSelectedType] = useState<WorkspaceType>('personal');
  const [emailInput, setEmailInput] = useState('');
  const [sentEmail, setSentEmail] = useState('');
  const [devMagicUrl, setDevMagicUrl] = useState<string | null>(null);
  const [authStep, setAuthStep] = useState<'input' | 'sent'>('input');
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const activeMeta = WORKSPACE_TYPES[selectedType];

  useEffect(() => {
    if (session) router.replace('/dashboard');
  }, [session, router]);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const handleRequestMagicLink = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!emailInput) return;

    setPendingWorkspaceType(selectedType);
    setIsLoadingAuth(true);
    setAuthStatus('Sending magic link...');

    try {
      const res = await fetch(`${API_BASE_URL}/auth/request-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setSentEmail(emailInput);
        setAuthStep('sent');
        setResendCooldown(30);
        if (data.token) {
          setDevMagicUrl(
            `${window.location.origin}/verify?token=${data.token}&workspaceType=${selectedType}`,
          );
        }
        setAuthStatus(null);
      } else {
        setAuthStatus(data.error || 'Failed to send magic link');
      }
    } catch (err) {
      console.error(err);
      setAuthStatus('Could not reach API server. Ensure Fastify is running.');
    } finally {
      setIsLoadingAuth(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#030307] text-gray-100 font-sans selection:bg-cyan-500/30 overflow-x-hidden relative">
      {/* Background Ambient Glows */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[20%] w-[50vw] h-[50vw] rounded-full bg-cyan-600/15 blur-[160px] mix-blend-screen" />
        <div className="absolute bottom-[0%] right-[10%] w-[45vw] h-[45vw] rounded-full bg-blue-600/15 blur-[160px] mix-blend-screen" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff05_1px,transparent_1px),linear-gradient(to_bottom,#ffffff05_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]" />
      </div>

      {/* Navigation Header */}
      <header className="sticky top-0 z-50 bg-[#05050a]/75 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.4)]">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <span className="text-2xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-gray-100 to-gray-300">
              Stellar<span className="text-cyan-400">Alerts</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-gray-300">
            <a href="#workspaces" className="hover:text-cyan-400 transition-colors">Workspaces</a>
            <a href="#how-it-works" className="hover:text-cyan-400 transition-colors">How It Works</a>
            <a href="#architecture" className="hover:text-cyan-400 transition-colors">Architecture</a>
          </nav>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              Stellar Testnet Live
            </div>
            <Link
              href={`/auth/signin?workspaceType=${selectedType}`}
              className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-sm shadow-[0_0_25px_rgba(6,182,212,0.4)] transition-all"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-6 pt-16 sm:pt-20 pb-16 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold mb-7">
          100% Non-Custodial · Watch-Only Stellar Monitoring
        </div>

        <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white max-w-5xl mx-auto leading-[1.08] mb-6">
          Real-time Stellar alerts, <br className="hidden sm:block" />
          <span className="bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 via-emerald-300 to-violet-400">
            built for your workspace.
          </span>
        </h1>

        <p className="text-base sm:text-xl text-gray-300 max-w-3xl mx-auto font-normal leading-relaxed mb-10">
          Start with a clean Personal workspace for freelance payments, a Business workspace for merchant &amp; treasury teams, or a Project workspace for developers and Soroban contracts.
        </p>

        {/* Workspace-Aware Quick Sign-In Card */}
        <div className="max-w-2xl mx-auto bg-[#0d0d16]/90 backdrop-blur-2xl p-6 sm:p-8 rounded-3xl border border-white/15 shadow-[0_0_60px_rgba(6,182,212,0.18)] mb-12 text-left">
          <div className="grid grid-cols-3 gap-2 mb-6" role="tablist" aria-label="Choose your workspace type">
            {PUBLIC_WORKSPACE_TYPES.map((typeId) => {
              const option = WORKSPACE_TYPES[typeId];
              const isActive = selectedType === typeId;
              return (
                <button
                  key={typeId}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`hero-workspace-tab-${typeId}`}
                  onClick={() => {
                    setSelectedType(typeId);
                    setAuthStep('input');
                    setAuthStatus(null);
                  }}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    isActive
                      ? `${option.borderActiveClass} text-white`
                      : 'border-white/10 bg-white/[0.02] text-gray-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-bold truncate">{option.label}</div>
                  <div className="text-[10px] sm:text-[11px] text-gray-400 truncate mt-0.5">
                    {option.audienceHint}
                  </div>
                </button>
              );
            })}
          </div>

          {authStep === 'input' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white">{activeMeta.authTitle}</h2>
                  <p className="text-xs text-gray-400 mt-0.5">{activeMeta.tagline}</p>
                </div>
                <span className={`self-start px-2.5 py-1 rounded-full border text-[10px] font-semibold shrink-0 ${activeMeta.badgeClass}`}>
                  {activeMeta.primaryAuthMethod === 'wallet' ? 'Wallet-first' : 'Email-first'}
                </span>
              </div>

              {activeMeta.primaryAuthMethod === 'wallet' ? (
                <>
                  <DIDSignInButton
                    label="Connect Freighter Wallet (Recommended)"
                    redirectTo={activeMeta.postAuthRoute}
                    onBeforeSignIn={() => setPendingWorkspaceType(selectedType)}
                  />
                  <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest text-gray-500">
                    <span className="h-px flex-1 bg-white/10" />
                    or sign in with email
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                  <form onSubmit={handleRequestMagicLink} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="builder@project.xyz"
                      className="flex-1 px-4 py-3 rounded-xl bg-[#141422] border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:border-violet-500/60 text-sm font-medium transition-all"
                    />
                    <button
                      type="submit"
                      disabled={isLoadingAuth}
                      className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingAuth ? 'Sending...' : 'Send Magic Link'}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <form onSubmit={handleRequestMagicLink} className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder={selectedType === 'business' ? 'finance@company.com' : 'you@example.com'}
                        className="flex-1 px-5 py-3.5 rounded-xl bg-[#141422] border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500/60 text-sm font-medium transition-all"
                      />
                      <button
                        type="submit"
                        disabled={isLoadingAuth}
                        className={`px-6 py-3.5 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0 ${WORKSPACE_CARD_STYLES[selectedType].buttonClass}`}
                      >
                        {isLoadingAuth ? (
                          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          'Send Magic Link →'
                        )}
                      </button>
                    </div>
                  </form>

                  <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest text-gray-500">
                    <span className="h-px flex-1 bg-white/10" />
                    or use a Stellar wallet
                    <span className="h-px flex-1 bg-white/10" />
                  </div>

                  <DIDSignInButton
                    redirectTo={activeMeta.postAuthRoute}
                    onBeforeSignIn={() => setPendingWorkspaceType(selectedType)}
                  />
                </>
              )}

              {authStatus && <p className="text-xs text-red-400 font-medium">{authStatus}</p>}
            </div>
          ) : (
            <div className="space-y-5 text-center py-2">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-xl mx-auto">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Check your email</h3>
                <p className="text-sm text-gray-300 mt-1">
                  We sent a login link for <strong className="text-cyan-300">{activeMeta.label}</strong> to{' '}
                  <strong className="text-white font-mono">{sentEmail}</strong>.
                </p>
              </div>

              {devMagicUrl && (
                <a
                  href={devMagicUrl}
                  className="block w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs text-center shadow-lg transition-all cursor-pointer"
                >
                  Click to Authenticate Instantly (Dev) →
                </a>
              )}

              <div className="flex items-center justify-center gap-4 pt-1">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || isLoadingAuth}
                  onClick={() => handleRequestMagicLink()}
                  className="px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
                >
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Magic Link'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthStep('input');
                    setDevMagicUrl(null);
                  }}
                  className="text-xs text-gray-400 hover:text-gray-200 underline cursor-pointer"
                >
                  Use another email
                </button>
              </div>
            </div>
          )}

          {/* Trust Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 mt-6 border-t border-white/10 text-center">
            <div className="rounded-xl bg-white/5 border border-white/5 p-3">
              <div className="text-base font-extrabold text-cyan-400">100%</div>
              <div className="text-[11px] text-gray-400 mt-0.5">Non-Custodial</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/5 p-3">
              <div className="text-base font-extrabold text-emerald-400">&lt; 2s</div>
              <div className="text-[11px] text-gray-400 mt-0.5">Alert Latency</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/5 p-3">
              <div className="text-base font-extrabold text-violet-400">Role-Scoped</div>
              <div className="text-[11px] text-gray-400 mt-0.5">Zero Clutter</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/5 p-3">
              <div className="text-base font-extrabold text-blue-400">Zero</div>
              <div className="text-[11px] text-gray-400 mt-0.5">Keys Stored</div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Workspace Types Section */}
      <section id="workspaces" className="relative z-10 max-w-7xl mx-auto px-6 py-20 border-t border-white/10">
        <div className="text-center mb-14">
          <span className="inline-flex px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-gray-300 mb-4">
            One Identity · Multiple Workspaces
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Only What You Need. Nothing You Don&apos;t.
          </h2>
          <p className="text-gray-400 text-base mt-3 max-w-2xl mx-auto">
            Each workspace exposes only the tools authorized for your role — so freelancers stay focused on payments while businesses and developers get the depth they need.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
          {PUBLIC_WORKSPACE_TYPES.map((typeId) => {
            const ws = WORKSPACE_TYPES[typeId];
            const style = WORKSPACE_CARD_STYLES[typeId];
            return (
              <div
                key={typeId}
                data-testid={`landing-workspace-card-${typeId}`}
                className={`p-7 rounded-3xl bg-[#0c0c16]/85 border border-white/10 ${style.cardBorder} transition-all duration-300 flex flex-col justify-between gap-6`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${style.iconBg}`}>
                      <WorkspaceTypeIcon type={typeId} />
                    </div>
                    <span className={`px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${ws.badgeClass}`}>
                      {ws.shortLabel}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-white">{ws.label}</h3>
                    <p className="text-xs font-semibold text-gray-400 mt-1">{ws.audienceHint}</p>
                  </div>

                  <p className="text-sm text-gray-300 leading-relaxed">{ws.tagline}</p>

                  <ul className="space-y-2.5 pt-2 border-t border-white/10">
                    {ws.includedAccess.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-xs text-gray-300">
                        <svg
                          className={`w-4 h-4 shrink-0 mt-0.5 ${style.bulletColor}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2.5}
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={`/auth/signin?workspaceType=${typeId}`}
                  data-testid={`landing-workspace-cta-${typeId}`}
                  onClick={() => setPendingWorkspaceType(typeId)}
                  className={`w-full py-3.5 px-5 rounded-2xl font-bold text-sm text-center transition-all ${style.buttonClass}`}
                >
                  {ws.ctaLabel} →
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="relative z-10 max-w-5xl mx-auto px-6 py-20 border-t border-white/10">
        <div className="text-center mb-14">
          <h2 className="text-3xl font-extrabold text-white tracking-tight">How It Works</h2>
          <p className="text-gray-400 text-sm mt-2">From sign-in to your first alert in under 2 minutes.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              step: '1',
              title: 'Pick Your Workspace',
              body: 'Start Personal for freelance payments, Business for merchant/treasury monitoring, or Project for API & Soroban workflows.',
              badge: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
            },
            {
              step: '2',
              title: 'Connect Watch-Only Keys',
              body: 'Add a public Stellar address (G...) or Soroban contract (C...). Your secret keys are never requested.',
              badge: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
            },
            {
              step: '3',
              title: 'Receive Instant Alerts',
              body: 'Get notified via 1-click Telegram, branded email receipts, or signed webhooks seconds after ledger close.',
              badge: 'bg-violet-500/20 text-violet-400 border-violet-500/30',
            },
          ].map((item) => (
            <div key={item.step} className="p-6 rounded-2xl bg-white/5 border border-white/10 text-center space-y-3">
              <span className={`w-10 h-10 rounded-full font-extrabold text-sm flex items-center justify-center mx-auto border ${item.badge}`}>
                {item.step}
              </span>
              <h3 className="text-lg font-bold text-white">{item.title}</h3>
              <p className="text-xs text-gray-400 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Architecture Showcase */}
      <section id="architecture" className="relative z-10 max-w-6xl mx-auto px-6 py-20 border-t border-white/10">
        <div className="bg-gradient-to-br from-[#0e0e1a] to-[#07070e] rounded-3xl border border-white/10 p-8 md:p-12 shadow-2xl">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-10">
            <div className="max-w-xl space-y-4">
              <span className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-semibold">
                Open Source Architecture
              </span>
              <h2 className="text-3xl font-extrabold text-white tracking-tight">Non-Custodial by Design</h2>
              <p className="text-gray-400 text-sm leading-relaxed">
                Built on Horizon &amp; Soroban ingestion workers, PostgreSQL + Prisma, Redis + BullMQ dispatch queues, and a workspace-scoped RBAC API.
              </p>
            </div>

            <div className="w-full lg:w-auto flex flex-col gap-3">
              <Link
                href={`/auth/signin?workspaceType=${selectedType}`}
                className="px-8 py-4 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-sm shadow-[0_0_30px_rgba(6,182,212,0.4)] transition-all text-center"
              >
                {activeMeta.ctaLabel} →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/10 py-10 bg-[#020205]">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">StellarAlerts</span>
            <span className="text-xs text-gray-500">Personal · Business · Project Workspaces</span>
          </div>
          <p className="text-xs text-gray-500">Released under the MIT License</p>
        </div>
      </footer>
    </div>
  );
}
