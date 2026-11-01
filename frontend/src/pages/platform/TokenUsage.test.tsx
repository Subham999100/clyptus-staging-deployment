// ============================================================
// Platform TokenUsage Page Tests
// ============================================================

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TokenUsage } from './TokenUsage';
import { PlatformService } from '../../services/platform.service';

vi.mock('../../services/platform.service', () => ({
  PlatformService: {
    read: vi.fn(),
    write: vi.fn(),
  },
}));

let mockUser = {
  userId: 'plat_user_1',
  role: 'PLATFORM_SUPER_ADMIN',
  permissions: [] as string[],
};

vi.mock('../../store/auth.store', () => ({
  useAuthStore: (selector: any) => selector({ user: mockUser }),
}));

describe('TokenUsage Page', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    vi.clearAllMocks();
    mockUser = {
      userId: 'plat_user_1',
      role: 'PLATFORM_SUPER_ADMIN',
      permissions: [],
    };
  });

  afterEach(() => {
    cleanup();
  });

  const mockOverviewData = {
    totalActiveTokens: 50000,
    totalTokensAllocated: 120000,
    totalTokensConsumed: 70000,
    totalTokensReserved: 5000,
    totalLedgerTransactions: 15,
    topConsumingOrganisations: [
      {
        organisationId: 'org_acme',
        organisationName: 'Acme Corp',
        organisationSlug: 'acme-corp',
        status: 'ACTIVE',
        balance: 15000,
        consumedTokens: 45000,
        allocatedTokens: 60000,
        monthlyMaxAllocation: 25000,
        singleTxLimit: 10000,
      },
    ],
  };

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <TokenUsage />
      </QueryClientProvider>,
    );

  it('displays Monthly Limit and Tx Limit columns and values', async () => {
    vi.mocked(PlatformService.read).mockImplementation(async (path: string) => {
      if (path === 'token-usage') return mockOverviewData;
      if (path === 'token-transactions') return { data: [], meta: { total: 0, page: 1, totalPages: 0 } };
      return {};
    });

    renderComponent();

    expect(await screen.findByText('Monthly Limit')).toBeTruthy();
    expect(screen.getByText('Tx Limit')).toBeTruthy();
    expect(screen.getByText('25,000')).toBeTruthy();
    expect(screen.getByText('10,000')).toBeTruthy();
  });

  it('pre-fills Allocation rules modal with existing limits and submits patch', async () => {
    vi.mocked(PlatformService.read).mockImplementation(async (path: string) => {
      if (path === 'token-usage') return mockOverviewData;
      if (path === 'token-transactions') return { data: [], meta: { total: 0, page: 1, totalPages: 0 } };
      return {};
    });
    vi.mocked(PlatformService.write).mockResolvedValue({ id: 'limit_1' });

    renderComponent();

    const rulesButton = await screen.findByText('Allocation rules');
    fireEvent.click(rulesButton);

    const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    expect(inputs).toHaveLength(2);
    expect(inputs[0].value).toBe('25000');
    expect(inputs[1].value).toBe('10000');

    // Change value and save
    fireEvent.change(inputs[0], { target: { value: '30000' } });
    fireEvent.click(screen.getByText('Confirm'));

    await waitFor(() => {
      expect(PlatformService.write).toHaveBeenCalledWith(
        'tokens/organisations/org_acme/limits',
        expect.objectContaining({
          monthlyMaxAllocation: 30000,
          singleTxLimit: 10000,
        }),
        'patch',
      );
    });

    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('allows Platform Admin with platform.tokens.allocate permission to see Allocation rules without tokens.adjust', async () => {
    mockUser = {
      userId: 'plat_admin_1',
      role: 'PLATFORM_ADMIN',
      permissions: ['platform.tokens.read', 'platform.tokens.allocate'],
    };

    vi.mocked(PlatformService.read).mockImplementation(async (path: string) => {
      if (path === 'token-usage') return mockOverviewData;
      if (path === 'token-transactions') return { data: [], meta: { total: 0, page: 1, totalPages: 0 } };
      return {};
    });

    renderComponent();

    expect(await screen.findByText('Actions')).toBeTruthy();
    expect(screen.getByText('Allocation rules')).toBeTruthy();
    expect(screen.queryByText('Adjust tokens')).toBeNull();
  });
});
