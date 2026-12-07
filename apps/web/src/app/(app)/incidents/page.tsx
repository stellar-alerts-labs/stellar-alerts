'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import AuditWorkspace from '@/components/dashboard/AuditWorkspace';
import { IncidentCorrelationTimeline } from '@/components/alerts/IncidentCorrelationTimeline';
import { useDashboardData } from '@/hooks/useDashboardData';

const SAMPLE_INCIDENTS = [
  {
    id: 'INC-84920',
    title: 'Anomalous High-Frequency Withdrawal Spurt',
    severity: 'critical' as const,
    status: 'Investigating',
    asset: 'XLM',
    amount: '42,500',
    updated: '15m ago',
  },
  {
    id: 'INC-84917',
    title: 'Unrecognized Counterparty Burst on Treasury Hot Wallet',
    severity: 'warning' as const,
    status: 'Unassigned',
    asset: 'USDC',
    amount: '18,200',
    updated: '42m ago',
  },
  {
    id: 'INC-84904',
    title: 'Suspected Address Poisoning Dust Transfer',
    severity: 'info' as const,
    status: 'Resolved',
    asset: 'XLM',
    amount: '0.0001',
    updated: '3h ago',
  },
];

const SEVERITY_BADGE: Record<'critical' | 'warning' | 'info', string> = {
  critical: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  info: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
};

export default function IncidentsPage() {
  const { data: session } = useSession();
  const { payments } = useDashboardData();

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-3">
            Security &amp; Incident Ops
          </div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">Incidents &amp; Audit Workspace</h1>
          <p className="text-gray-400 text-sm mt-1 max-w-2xl">
            Triage active security incidents, inspect correlated alert bursts, and collaborate on transaction audits.
          </p>
        </div>

        <Link
          href="/dashboard/rules/new"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-200 transition-colors shrink-0"
        >
          + Create Detection Rule
        </Link>
      </div>

      {/* Incident Queue */}
      <section className="rounded-3xl border border-white/10 bg-[#0c0c14]/80 backdrop-blur-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Active Incident Queue</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Select an incident to open the collaborative triage workspace.
            </p>
          </div>
          <span className="text-xs text-gray-400 font-mono">{SAMPLE_INCIDENTS.length} incidents</span>
        </div>

        <div className="divide-y divide-white/10 rounded-2xl border border-white/10 overflow-hidden">
          {SAMPLE_INCIDENTS.map((incident) => (
            <Link
              key={incident.id}
              href={`/dashboard/triage/${incident.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white/[0.02] hover:bg-white/[0.06] transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono text-cyan-400">{incident.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${SEVERITY_BADGE[incident.severity]}`}
                  >
                    {incident.severity}
                  </span>
                  <span className="text-[11px] text-gray-400">{incident.status}</span>
                </div>
                <p className="text-sm font-semibold text-white truncate">{incident.title}</p>
              </div>

              <div className="flex items-center gap-4 shrink-0 text-xs">
                <span className="font-mono text-gray-300">
                  {incident.amount} {incident.asset}
                </span>
                <span className="text-gray-500">{incident.updated}</span>
                <span className="text-cyan-400 font-semibold">Triage →</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Correlated Alert Timeline */}
      <section className="space-y-3">
        <IncidentCorrelationTimeline alerts={payments} />
      </section>

      {/* Collaborative Audit Workspace */}
      <section className="space-y-3">
        <AuditWorkspace
          payments={payments}
          currentUser={{
            id: session?.user?.id || session?.user?.email || 'anonymous',
            name: session?.user?.name || session?.user?.email || 'Auditor',
          }}
        />
      </section>
    </div>
  );
}
