import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { candidateApi } from './api';

const page = (items: unknown[], totalPages = 1) => ({ items, page: 1, limit: 100, total: items.length, totalPages });

describe('candidateApi saved jobs (server-backed)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads every page of saved jobs from the backend', async () => {
    const get = vi
      .spyOn(candidateApi, 'get')
      .mockResolvedValueOnce({ items: [{ id: 's1', jobId: 'j1' }], totalPages: 2 } as never)
      .mockResolvedValueOnce({ items: [{ id: 's2', jobId: 'j2' }], totalPages: 2 } as never);
    const jobs = await candidateApi.getSavedJobs();
    expect(jobs.map((j) => j.jobId)).toEqual(['j1', 'j2']);
    expect(get).toHaveBeenNthCalledWith(1, '/candidate/saved-jobs?page=1&limit=100');
    expect(get).toHaveBeenNthCalledWith(2, '/candidate/saved-jobs?page=2&limit=100');
  });

  it('toggle saves with PUT when not saved and removes with DELETE when saved', async () => {
    const get = vi.spyOn(candidateApi, 'get').mockResolvedValue(page([]) as never);
    const put = vi.spyOn(candidateApi, 'put').mockResolvedValue({} as never);
    const del = vi.spyOn(candidateApi, 'delete').mockResolvedValue({} as never);
    expect((await candidateApi.toggleSaveJob({ id: 'j1' })).saved).toBe(true);
    expect(put).toHaveBeenCalledWith('/candidate/saved-jobs/j1', {});

    get.mockResolvedValue(page([{ id: 's1', jobId: 'j1' }]) as never);
    expect((await candidateApi.toggleSaveJob({ id: 'j1' })).saved).toBe(false);
    expect(del).toHaveBeenCalledWith('/candidate/saved-jobs/j1');
  });

  it('surfaces server errors instead of pretending the toggle worked', async () => {
    vi.spyOn(candidateApi, 'get').mockResolvedValue(page([]) as never);
    vi.spyOn(candidateApi, 'put').mockRejectedValue(new Error('boom'));
    await expect(candidateApi.toggleSaveJob({ id: 'j1' })).rejects.toThrow('boom');
  });

  it('uploads legacy localStorage saved jobs once, then clears the key', async () => {
    localStorage.setItem('clyptus_candidate_saved_jobs', JSON.stringify([{ jobId: 'old1' }, { jobId: 'old2' }]));
    // the migration latch is module-level, so use a fresh module instance
    vi.resetModules();
    const fresh = (await import('./api')).candidateApi;
    const put = vi.spyOn(fresh, 'put').mockResolvedValue({} as never);
    vi.spyOn(fresh, 'get').mockResolvedValue(page([]) as never);
    await fresh.getSavedJobs();
    expect(localStorage.getItem('clyptus_candidate_saved_jobs')).toBeNull();
    expect(put).toHaveBeenCalledWith('/candidate/saved-jobs/old1', {});
    expect(put).toHaveBeenCalledWith('/candidate/saved-jobs/old2', {});
  });
});

describe('candidateApi notifications (server-backed)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps server notifications and merges recruiter messages newest first', async () => {
    vi.spyOn(candidateApi, 'get').mockImplementation((async (url: string) => {
      if (url.startsWith('/candidate/notifications')) {
        return {
          items: [
            { id: 'n1', type: 'APPLICATION_STATUS', title: 'Moved', body: 'to shortlisted', read: false, createdAt: '2026-01-02T00:00:00.000Z' },
          ],
        };
      }
      return [
        { id: 'recruiter-message-m1', title: 'Msg', message: 'hi', type: 'RECRUITER_MESSAGE', read: false, createdAt: '2026-01-03T00:00:00.000Z' },
      ];
    }) as never);
    const list = await candidateApi.getNotifications();
    expect(list.map((n) => n.id)).toEqual(['recruiter-message-m1', 'n1']);
    expect(list[1]).toMatchObject({ message: 'to shortlisted', read: false, link: '/candidate/applications' });
  });

  it('routes mark-read to the right endpoint', async () => {
    const patch = vi.spyOn(candidateApi, 'patch').mockResolvedValue({} as never);
    const post = vi.spyOn(candidateApi, 'post').mockResolvedValue({} as never);
    vi.spyOn(candidateApi, 'getNotifications').mockResolvedValue([]);
    await candidateApi.markNotificationRead('n1');
    expect(patch).toHaveBeenCalledWith('/candidate/notifications/n1/read', {});
    await candidateApi.markNotificationRead('recruiter-message-m1');
    expect(patch).toHaveBeenCalledWith('/candidate/recruiter-messages/m1/read', {});
    await candidateApi.markAllNotificationsRead();
    expect(post).toHaveBeenCalledWith('/candidate/notifications/read-all', {});
    expect(patch).toHaveBeenCalledWith('/candidate/recruiter-messages/read-all', {});
  });
});
