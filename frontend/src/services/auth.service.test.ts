import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();
const get = vi.fn();
vi.mock('./api', () => ({ apiClient: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a) } }));

import { AuthService } from './auth.service';

describe('AuthService organisation invitations', () => {
  beforeEach(() => {
    post.mockReset().mockResolvedValue({ ok: true });
    get.mockReset().mockResolvedValue({});
  });

  it('accepts via the real backend route /org/invitations/accept', async () => {
    const payload = { token: 't', firstName: 'A', lastName: 'B', password: 'secret-password-1' };
    await AuthService.acceptOrganisationInvitation(payload);
    expect(post).toHaveBeenCalledWith('/org/invitations/accept', payload);
  });

  it('previews via /org/invitations/preview with the token as a query param', async () => {
    await AuthService.previewOrganisationInvitation('abc');
    expect(get).toHaveBeenCalledWith('/org/invitations/preview', { params: { token: 'abc' } });
  });
});
