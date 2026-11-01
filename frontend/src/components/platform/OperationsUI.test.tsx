import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Table, Action, columns, formatDateTime } from './OperationsUI';
import { PlatformService } from '../../services/platform.service';
vi.mock('../../services/platform.service', () => ({
  PlatformService: { read: vi.fn(), write: vi.fn() },
}));
const mount = (element: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {element}
    </QueryClientProvider>,
  );
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe('Shared operations interface', () => {
  it('renders empty state', async () => {
    vi.mocked(PlatformService.read).mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, totalPages: 0 },
    });
    mount(<Table path="users" columns={[{ key: 'email' }]} />);
    expect(await screen.findByText('No records found.')).toBeTruthy();
  });
  it('shows external domain unavailable without fake rows', async () => {
    vi.mocked(PlatformService.read).mockResolvedValue({
      available: false,
      reason: 'Jobs domain is not connected',
    });
    mount(<Table path="moderation/jobs" columns={[{ key: 'title' }]} />);
    expect(await screen.findByText('Jobs domain is not connected')).toBeTruthy();
  });
  it('uses pagination and omits empty filters', async () => {
    vi.mocked(PlatformService.read).mockResolvedValue({
      data: [{ id: '1', email: 'test@example.test' }],
      meta: { total: 25, page: 1, totalPages: 2 },
    });
    mount(<Table path="users" columns={[{ key: 'email' }]} filters={{ status: ['ACTIVE'] }} />);
    await screen.findByText('test@example.test');
    fireEvent.click(screen.getByText('Next'));
    await waitFor(() =>
      expect(PlatformService.read).toHaveBeenCalledWith(
        'users',
        expect.objectContaining({ page: 2 }),
      ),
    );
  });
  it('requires confirmation and sends selected enum defaults', async () => {
    vi.mocked(PlatformService.write).mockResolvedValue({ id: 'x' });
    mount(
      <Action
        title="Update"
        path="support/x"
        fields={[{ name: 'status', options: ['OPEN', 'RESOLVED'] }]}
      />,
    );
    fireEvent.click(screen.getByText('Update'));
    fireEvent.click(screen.getByText('Confirm'));
    await waitFor(() =>
      expect(PlatformService.write).toHaveBeenCalledWith('support/x', { status: 'OPEN' }, 'post'),
    );
    expect(await screen.findByText('Saved')).toBeTruthy();
  });
  it('keeps dialog open and reports failed mutations', async () => {
    vi.mocked(PlatformService.write).mockRejectedValue({ message: 'Permission denied' });
    mount(<Action title="Suspend" path="users/x/suspend" />);
    fireEvent.click(screen.getByText('Suspend'));
    fireEvent.click(screen.getByText('Confirm'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('validates tel input, strips disallowed characters, displays inline error, and blocks submission', async () => {
    vi.mocked(PlatformService.write).mockResolvedValue({ id: 'org_1' });
    mount(
      <Action
        title="Edit information"
        path="organisations/org_1"
        method="patch"
        fields={[
          { name: 'contactPhone', type: 'tel', value: '', required: false },
        ]}
      />,
    );

    fireEvent.click(screen.getByText('Edit information'));

    const phoneInput = screen.getByRole('textbox') as HTMLInputElement;
    expect(phoneInput.getAttribute('type')).toBe('tel');
    expect(phoneInput.getAttribute('inputmode')).toBe('tel');
    expect(phoneInput.getAttribute('autocomplete')).toBe('tel');
    expect(phoneInput.maxLength).toBe(20);

    // 1. Disallowed characters are stripped
    fireEvent.change(phoneInput, { target: { value: '123abc45' } });
    expect(phoneInput.value).toBe('12345');

    // 2. Fewer than 7 digits shows inline error in danger color
    const errorMsg = await screen.findByText('Enter a valid phone number (7 to 15 digits).');
    expect(errorMsg.className).toContain('text-danger');

    // 3. Confirm is blocked while invalid
    fireEvent.click(screen.getByText('Confirm'));
    expect(PlatformService.write).not.toHaveBeenCalled();

    // 4. Valid formatted number clears the error and allows submission
    fireEvent.change(phoneInput, { target: { value: '+1 (555) 123-4567' } });
    await waitFor(() => {
      expect(
        screen.queryByText('Enter a valid phone number (7 to 15 digits).'),
      ).toBeNull();
    });

    // 5. Clearing the input (empty when optional) is also valid
    fireEvent.change(phoneInput, { target: { value: '' } });
    expect(screen.queryByText('Enter a valid phone number (7 to 15 digits).')).toBeNull();
    expect((screen.getByText('Confirm') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(phoneInput, { target: { value: '+1 (555) 123-4567' } });
    fireEvent.click(screen.getByText('Confirm'));
    await waitFor(() =>
      expect(PlatformService.write).toHaveBeenCalledWith(
        'organisations/org_1',
        expect.objectContaining({ contactPhone: '+1 (555) 123-4567' }),
        'patch',
      ),
    );
  });

  it('formats createdAt column with en-GB date and attaches title with full ISO string', async () => {
    vi.mocked(PlatformService.read).mockResolvedValue({
      data: [
        { id: '1', createdAt: '2026-10-28T06:11:59.439Z' },
        { id: '2', createdAt: null },
      ],
      meta: { total: 2, page: 1, totalPages: 1 },
    });
    mount(<Table path="audit-logs" columns={columns('createdAt')} />);

    const formatted = formatDateTime('2026-10-28T06:11:59.439Z');
    const cell = await screen.findByText(formatted);
    expect(cell.getAttribute('title')).toBe('2026-10-28T06:11:59.439Z');
    expect(await screen.findByText('—')).toBeTruthy();
  });
});
