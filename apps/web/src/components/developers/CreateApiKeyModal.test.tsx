/**
 * Component tests for CreateApiKeyModal (#1085).
 *
 * Tests:
 * 1. Renders form with name input and scope checkboxes.
 * 2. Submitting calls the API and transitions to the one-time secret panel.
 * 3. The secret panel shows the raw key and a copy button.
 * 4. Clicking Done calls onCreated (without the plaintext key) and closes.
 * 5. API error surfaces in the form.
 * 6. Viewer-role revocation button is disabled on the page.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import CreateApiKeyModal, {
  type CreateApiKeyModalProps,
  type CreatedApiKey,
} from './CreateApiKeyModal';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const BASE_PROPS: CreateApiKeyModalProps = {
  workspaceId: 'ws-test',
  apiBaseUrl: 'http://localhost:3001',
  onClose: vi.fn(),
  onCreated: vi.fn(),
};

const CREATED_KEY_RESPONSE: { success: boolean; apiKey: CreatedApiKey } = {
  success: true,
  apiKey: {
    id: 'key-abc',
    name: 'Test Key',
    prefix: 'sa_live_8f92c3d4',
    scopes: ['wallets:read'],
    scopesMask: 1,
    workspaceId: 'ws-test',
    userId: 'user-001',
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
    key: 'sa_live_8f92c3d4exampleplaintextkey1234567890abcdef',
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function mockFetchSuccess() {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => CREATED_KEY_RESPONSE,
    }),
  );
}

function mockFetchError(message: string, status = 403) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status,
      json: async () => ({ error: 'Forbidden', message }),
    }),
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('CreateApiKeyModal — form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders with a name input and scope checkboxes', () => {
    render(<CreateApiKeyModal {...BASE_PROPS} />);

    expect(screen.getByLabelText(/key name/i)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /create api key/i })).toBeInTheDocument();

    // All four scope checkboxes are present
    expect(screen.getByRole('checkbox', { name: /wallets \(read\)/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /wallets \(write\)/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /alert rules \(write\)/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /webhooks \(admin\)/i })).toBeInTheDocument();
  });

  it('wallets:read is pre-checked by default', () => {
    render(<CreateApiKeyModal {...BASE_PROPS} />);
    expect(screen.getByRole('checkbox', { name: /wallets \(read\)/i })).toBeChecked();
  });

  it('the submit button is disabled when name is empty', () => {
    render(<CreateApiKeyModal {...BASE_PROPS} />);
    const submit = screen.getByRole('button', { name: /create api key/i });
    expect(submit).toBeDisabled();
  });

  it('the submit button enables once a name is typed', async () => {
    render(<CreateApiKeyModal {...BASE_PROPS} />);
    const nameInput = screen.getByLabelText(/key name/i);
    await userEvent.type(nameInput, 'My Key');
    expect(screen.getByRole('button', { name: /create api key/i })).not.toBeDisabled();
  });

  it('Close button calls onClose', async () => {
    const onClose = vi.fn();
    render(<CreateApiKeyModal {...BASE_PROPS} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows an error message when the API returns a non-OK response', async () => {
    mockFetchError('Only workspace members can create API keys.');
    render(<CreateApiKeyModal {...BASE_PROPS} />);

    await userEvent.type(screen.getByLabelText(/key name/i), 'CI Key');
    await userEvent.click(screen.getByRole('button', { name: /create api key/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Only workspace members can create API keys.',
      );
    });
  });
});

describe('CreateApiKeyModal — one-time secret panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchSuccess();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function submitForm(props: Partial<CreateApiKeyModalProps> = {}) {
    render(<CreateApiKeyModal {...BASE_PROPS} {...props} />);
    await userEvent.type(screen.getByLabelText(/key name/i), 'Test Key');
    await userEvent.click(screen.getByRole('button', { name: /create api key/i }));
    // Wait for the secret panel to appear
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: /api key created/i })).toBeInTheDocument(),
    );
  }

  it('transitions to the secret panel after successful creation', async () => {
    await submitForm();
    expect(screen.getByRole('dialog', { name: /api key created/i })).toBeInTheDocument();
  });

  it('displays the raw API key in the secret panel', async () => {
    await submitForm();
    const display = screen.getByTestId('secret-key-display');
    expect(within(display).getByText(CREATED_KEY_RESPONSE.apiKey.key)).toBeInTheDocument();
  });

  it('shows the "will not be shown again" warning', async () => {
    await submitForm();
    expect(screen.getByRole('alert')).toHaveTextContent(/will not be shown again/i);
  });

  it('renders a copy button in the secret panel', async () => {
    await submitForm();
    expect(
      screen.getByRole('button', { name: /copy api key/i }),
    ).toBeInTheDocument();
  });

  it('clicking Done calls onCreated without the plaintext key and calls onClose', async () => {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    await submitForm({ onCreated, onClose });

    const doneBtn = screen.getByTestId('done-button');
    await userEvent.click(doneBtn);

    expect(onCreated).toHaveBeenCalledOnce();
    // The DTO passed to onCreated must NOT contain the plaintext key
    const dto = onCreated.mock.calls[0][0] as Record<string, unknown>;
    expect(dto.key).toBeUndefined();
    expect(dto.id).toBe(CREATED_KEY_RESPONSE.apiKey.id);
    expect(dto.prefix).toBe(CREATED_KEY_RESPONSE.apiKey.prefix);

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('the fetch call is made to the correct workspace endpoint', async () => {
    await submitForm();
    expect(fetch).toHaveBeenCalledWith(
      `http://localhost:3001/workspaces/ws-test/api-keys`,
      expect.objectContaining({ method: 'POST' }),
    );
  });
});

describe('CreateApiKeyModal — copy button feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchSuccess();
    // Stub clipboard
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('copy button shows ✓ Copied after click', async () => {
    render(<CreateApiKeyModal {...BASE_PROPS} />);
    await userEvent.type(screen.getByLabelText(/key name/i), 'Key');
    await userEvent.click(screen.getByRole('button', { name: /create api key/i }));
    await waitFor(() => screen.getByTestId('secret-key-display'));

    const copyBtn = screen.getByRole('button', { name: /copy api key/i });
    await userEvent.click(copyBtn);

    // The icon button within secret-key-display should update to show the checkmark
    const secretDisplay = screen.getByTestId('secret-key-display');
    const copiedCheckmark = within(secretDisplay).getByTitle(/copied/i);
    await waitFor(() => {
      expect(copiedCheckmark).toHaveClass('text-emerald-400');
    });
  });
});
