import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const routeParams = vi.hoisted(() => ({
  current: { token: 'signed-receipt-token' } as { token?: string },
}));

vi.mock('next/navigation', () => ({
  useParams: () => routeParams.current,
}));

import PublicReceiptPage from './page';

const RECEIPT = {
  txHash: '7685776ceebcb978f1c425797e12ed9d59a69643a4114e48d84f0965f1878ab9',
  amount: '125.5000000',
  asset: 'USDC',
  assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  memo: 'Invoice 42',
  timestamp: '2026-12-01T10:30:00.000Z',
  sender: 'GAIH3U...QJZNSR',
  stellarExpertUrl:
    'https://stellar.expert/explorer/testnet/tx/7685776ceebcb978f1c425797e12ed9d59a69643a4114e48d84f0965f1878ab9',
};

function mockResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('/receipts/[token] public receipt page (#1078)', () => {
  beforeEach(() => {
    routeParams.current = { token: 'signed-receipt-token' };
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders a verified printable receipt card for a valid token', async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockResponse(200, { success: true, receipt: RECEIPT }) as unknown as Response,
    );

    render(<PublicReceiptPage />);

    expect(await screen.findByTestId('receipt-card')).toBeInTheDocument();
    expect(screen.getByText(/125\.5/)).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
    expect(screen.getByText('Invoice 42')).toBeInTheDocument();
    expect(screen.getByText('GAIH3U...QJZNSR')).toBeInTheDocument();
    expect(screen.getByText(/Dec 1, 2026/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /print receipt/i })).toBeInTheDocument();

    const explorerLink = screen.getByTestId('stellar-expert-link');
    expect(explorerLink).toHaveAttribute('href', RECEIPT.stellarExpertUrl);
    expect(explorerLink).toHaveAttribute('target', '_blank');
    expect(explorerLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/payments/public-receipt/signed-receipt-token'),
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('shows an expired state when the API reports the token has expired', async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockResponse(410, {
        error: { code: 'RECEIPT_TOKEN_EXPIRED', message: 'Receipt link has expired' },
      }) as unknown as Response,
    );

    render(<PublicReceiptPage />);

    expect(await screen.findByTestId('receipt-expired')).toHaveTextContent(
      /receipt link has expired/i,
    );
    expect(screen.queryByTestId('receipt-card')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /print receipt/i })).not.toBeInTheDocument();
  });

  it('shows an invalid state when the token signature cannot be verified', async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockResponse(400, {
        error: { code: 'INVALID_RECEIPT_TOKEN', message: 'Invalid receipt token' },
      }) as unknown as Response,
    );

    render(<PublicReceiptPage />);

    expect(await screen.findByTestId('receipt-invalid')).toHaveTextContent(
      /receipt link is invalid/i,
    );
    expect(screen.queryByTestId('receipt-card')).not.toBeInTheDocument();
  });

  it('supports switching between dark and light themes and printing', async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockResponse(200, { success: true, receipt: RECEIPT }) as unknown as Response,
    );
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<PublicReceiptPage />);
    await screen.findByTestId('receipt-card');

    const page = screen.getByTestId('public-receipt-page');
    expect(page).toHaveAttribute('data-theme', 'dark');

    fireEvent.click(screen.getByRole('button', { name: /switch to light mode/i }));
    expect(page).toHaveAttribute('data-theme', 'light');

    fireEvent.click(screen.getByRole('button', { name: /switch to dark mode/i }));
    expect(page).toHaveAttribute('data-theme', 'dark');

    fireEvent.click(screen.getByRole('button', { name: /print receipt/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('marks a missing token as invalid without calling the API', async () => {
    routeParams.current = {};
    render(<PublicReceiptPage />);

    await waitFor(() =>
      expect(screen.getByTestId('receipt-invalid')).toBeInTheDocument(),
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
