'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001';

export interface PublicReceipt {
  txHash: string;
  amount: string;
  asset: string;
  assetIssuer?: string | null;
  memo?: string | null;
  timestamp: string;
  sender: string;
  stellarExpertUrl: string;
}

type ReceiptStatus = 'loading' | 'valid' | 'expired' | 'invalid' | 'error';
type ReceiptTheme = 'dark' | 'light';

function shortenMiddle(value: string, head = 10, tail = 10): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)} UTC`;
}

function formatAmount(value: string): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 7,
  }).format(numeric);
}

export default function PublicReceiptPage() {
  const params = useParams<{ token?: string | string[] }>();
  const rawToken = params?.token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;

  const [theme, setTheme] = useState<ReceiptTheme>('dark');
  const [status, setStatus] = useState<ReceiptStatus>('loading');
  const [receipt, setReceipt] = useState<PublicReceipt | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('invalid');
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function loadReceipt() {
      setStatus('loading');
      setReceipt(null);

      try {
        const response = await fetch(
          `${API_BASE_URL}/payments/public-receipt/${encodeURIComponent(token as string)}`,
          { signal: controller.signal, cache: 'no-store' },
        );

        if (controller.signal.aborted || cancelled) return;

        if (response.status === 410) {
          setStatus('expired');
          return;
        }

        if (!response.ok) {
          setStatus(
            response.status === 400 ||
              response.status === 401 ||
              response.status === 403 ||
              response.status === 404
              ? 'invalid'
              : 'error',
          );
          return;
        }

        const data = await response.json();
        const nextReceipt = (data as { receipt?: PublicReceipt })?.receipt;
        if (!nextReceipt || typeof nextReceipt.txHash !== 'string') {
          setStatus('invalid');
          return;
        }

        if (!cancelled) {
          setReceipt(nextReceipt);
          setStatus('valid');
        }
      } catch {
        if (controller.signal.aborted || cancelled) return;
        setStatus('error');
      }
    }

    void loadReceipt();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [token]);

  const isDark = theme === 'dark';
  const shellClass = isDark
    ? 'min-h-screen bg-[#050508] text-slate-100 px-4 py-10 print:bg-white print:text-slate-900'
    : 'min-h-screen bg-slate-100 text-slate-900 px-4 py-10 print:bg-white print:text-slate-900';
  const cardClass = isDark
    ? 'rounded-3xl border border-white/10 bg-[#0b0b14] p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.55)] print:border-slate-300 print:bg-white print:text-slate-900 print:shadow-none'
    : 'rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl print:border-slate-300 print:shadow-none';
  const buttonClass = isDark
    ? 'rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70'
    : 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600/60';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const labelText = isDark ? 'text-slate-400' : 'text-slate-500';
  const divider = isDark ? 'border-white/10' : 'border-slate-200';
  const detailCard = isDark ? 'bg-white/[0.03]' : 'bg-slate-50';

  const explorerUrl =
    receipt?.stellarExpertUrl ||
    (receipt ? `https://stellar.expert/explorer/testnet/tx/${receipt.txHash}` : '');

  return (
    <div
      data-testid="public-receipt-page"
      data-theme={theme}
      className={shellClass}
      style={{ colorScheme: theme }}
    >
      <main className="mx-auto w-full max-w-xl space-y-5">
        <div className="flex items-center justify-between gap-3 print:hidden">
          <span className={`text-xs font-semibold uppercase tracking-[0.18em] ${mutedText}`}>
            Stellar Alerts · Public Receipt
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
              className={buttonClass}
            >
              {isDark ? 'Light mode' : 'Dark mode'}
            </button>
            {status === 'valid' && (
              <button type="button" onClick={() => window.print()} className={buttonClass}>
                Print receipt
              </button>
            )}
          </div>
        </div>

        {status === 'loading' && (
          <section role="status" className={cardClass}>
            <p className="text-sm">Verifying receipt link...</p>
          </section>
        )}

        {status === 'expired' && (
          <section role="alert" data-testid="receipt-expired" className={cardClass}>
            <h1 className="text-xl font-bold">This receipt link has expired</h1>
            <p className={`mt-2 text-sm ${mutedText}`}>
              Receipt links are time-limited for your privacy. Ask the sender to generate a new
              receipt link for this payment.
            </p>
          </section>
        )}

        {status === 'invalid' && (
          <section role="alert" data-testid="receipt-invalid" className={cardClass}>
            <h1 className="text-xl font-bold">This receipt link is invalid</h1>
            <p className={`mt-2 text-sm ${mutedText}`}>
              The link is malformed or its signature could not be verified. Check that you copied
              the complete URL from the sender.
            </p>
          </section>
        )}

        {status === 'error' && (
          <section role="alert" data-testid="receipt-error" className={cardClass}>
            <h1 className="text-xl font-bold">Could not load this receipt</h1>
            <p className={`mt-2 text-sm ${mutedText}`}>
              The verification service is unavailable right now. Please try again in a moment.
            </p>
          </section>
        )}

        {status === 'valid' && receipt && (
          <article
            data-testid="receipt-card"
            aria-label="Verified payment receipt"
            className={cardClass}
          >
            <header className={`flex items-start justify-between gap-4 border-b pb-5 ${divider}`}>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-500">
                  Verified Payment Receipt
                </p>
                <h1 className="mt-2 text-3xl font-extrabold tracking-tight">
                  {formatAmount(receipt.amount)}{' '}
                  <span className="text-cyan-500">{receipt.asset}</span>
                </h1>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-500">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Signed &amp; verified
              </span>
            </header>

            <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className={`rounded-xl p-3 ${detailCard}`}>
                <dt className={`text-[11px] font-semibold uppercase tracking-wider ${labelText}`}>
                  Timestamp
                </dt>
                <dd className="mt-1 text-sm font-medium">{formatTimestamp(receipt.timestamp)}</dd>
              </div>
              <div className={`rounded-xl p-3 ${detailCard}`}>
                <dt className={`text-[11px] font-semibold uppercase tracking-wider ${labelText}`}>
                  Memo
                </dt>
                <dd className="mt-1 break-words text-sm font-medium">
                  {receipt.memo ? receipt.memo : 'No memo'}
                </dd>
              </div>
              <div className={`rounded-xl p-3 ${detailCard}`}>
                <dt className={`text-[11px] font-semibold uppercase tracking-wider ${labelText}`}>
                  Sender
                </dt>
                <dd className="mt-1 break-all font-mono text-sm font-medium" title={receipt.sender}>
                  {receipt.sender}
                </dd>
              </div>
              <div className={`rounded-xl p-3 ${detailCard}`}>
                <dt className={`text-[11px] font-semibold uppercase tracking-wider ${labelText}`}>
                  Transaction
                </dt>
                <dd className="mt-1 break-all font-mono text-sm font-medium">
                  {shortenMiddle(receipt.txHash)}
                </dd>
              </div>
            </dl>

            <footer className={`mt-6 flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between ${divider}`}>
              <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                This read-only receipt confirms an on-chain Stellar payment. No workspace or
                account details are disclosed.
              </p>
              <a
                data-testid="stellar-expert-link"
                href={explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-500 hover:bg-cyan-500/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
              >
                Verify on Stellar Expert <span aria-hidden="true">↗</span>
              </a>
            </footer>
          </article>
        )}
      </main>
    </div>
  );
}
