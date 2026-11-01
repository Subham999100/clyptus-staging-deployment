// ============================================================
// Organisation portal — messages, notifications (with preferences &
// announcements) and tasks (optimistic complete).
// ============================================================

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ClipboardCheck, Megaphone, MessageSquare, Plus, Search, Send, Trash2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorMessage, Page } from '../lib/api';
import { fmtDate, fmtDateTime, fmtRelative, label } from '../lib/format';
import { qk, STALE } from '../lib/queryKeys';
import { usePermissions } from '../lib/session';
import { toast } from '../ui/toast';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  FilterChips,
  Input,
  PageHeader,
  PageSkeleton,
  Pagination,
  Select,
  Sheet,
  Textarea,
  cn,
} from '../ui/ui';

// ---------------- messages ----------------

interface Conversation {
  candidate: { id: string; name: string; headline: string | null };
  lastMessage: string;
  lastAt: string;
  unreadCount: number;
}

interface Thread {
  candidate: { id: string; name: string; headline: string | null };
  messages: { id: string; subject: string | null; body: string; sender: string; mine: boolean; createdAt: string }[];
  nextCursor: string | null;
}

interface MessagePage<T> { conversations?: T[]; messages?: Thread['messages']; candidate?: Thread['candidate']; oversight?: boolean; nextCursor: string | null }

export function MessagesPage() {
  const qc = useQueryClient();
  const { can, role } = usePermissions();
  const isRecruiter = role === 'RECRUITER';
  const [params, setParams] = useSearchParams();
  const active = params.get('candidate');
  const [body, setBody] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'unread' | 'replied' | 'closed'>('all');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [confirmingSend, setConfirmingSend] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const list = useInfiniteQuery({ queryKey: qk.messages.all, queryFn: ({ pageParam }) => api.get<MessagePage<Conversation>>('/org/messages', { cursor: pageParam || undefined }), initialPageParam: '' as string, getNextPageParam: (page) => page.nextCursor ?? undefined, staleTime: STALE.list });
  const latestList = useQuery({ queryKey: [...qk.messages.all, 'latest'], queryFn: () => api.get<MessagePage<Conversation>>('/org/messages'), staleTime: STALE.list, refetchInterval: 10000, refetchIntervalInBackground: false });
  const thread = useInfiniteQuery({ queryKey: qk.messages.thread(active ?? ''), queryFn: ({ pageParam }) => api.get<Thread>(`/org/messages/${active}`, { cursor: pageParam || undefined }), initialPageParam: '' as string, getNextPageParam: (page) => page.nextCursor ?? undefined, enabled: !!active });
  const latestThread = useQuery({ queryKey: [...qk.messages.thread(active ?? ''), 'latest'], queryFn: () => api.get<Thread>(`/org/messages/${active}`), enabled: !!active, staleTime: STALE.list, refetchInterval: active ? 10000 : false, refetchIntervalInBackground: false });
  const conversationPages = list.data?.pages ?? [];
  const conversationRows = [latestList.data, ...conversationPages.slice(1)].filter(Boolean).flatMap((page) => page?.conversations ?? []);
  const allConversations = [...new Map(conversationRows.map((conversation) => [conversation.candidate.id, conversation])).values()];
  const conversations = allConversations.filter((c) => {
    const matchesSearch = !searchQuery.trim() || c.candidate.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
    if (!matchesSearch) return false;
    if (activeFilter === 'unread') return c.unreadCount > 0;
    if (activeFilter === 'replied') return c.lastMessage && c.unreadCount === 0;
    if (activeFilter === 'closed') return false;
    return true;
  });
  const threadPages = thread.data?.pages ?? [];
  const messages = [...threadPages.slice(1)].reverse().flatMap((page) => page.messages ?? []).concat(latestThread.data?.messages ?? threadPages[0]?.messages ?? []);
  const threadCandidate = latestThread.data?.candidate ?? threadPages[0]?.candidate;
  useEffect(() => { setBody(''); setConfirmingSend(false); setRequestId(crypto.randomUUID()); }, [active]);
  useEffect(() => {
    // React effects may return only a cleanup function, never a Promise or other value.
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const conversationOpen = messages.some((message) => message.mine);
  const openingCost = isRecruiter && !conversationOpen ? 2 : 0;
  const send = useMutation({
    // Snapshot the message before optimistic state clears the editor.
    mutationFn: (message: { candidateId: string; body: string; requestId: string }) =>
      api.post<{ chargedTokens?: number }>(`/org/messages/${message.candidateId}`, { body: message.body, requestId: message.requestId }),
    onMutate: async (message) => {
      if (active === message.candidateId) setBody('');
      return { body: message.body, candidateId: message.candidateId };
    },
    onError: (e, _v, ctx) => {
      if (active === ctx?.candidateId) setBody(ctx?.body ?? '');
      toast.error(errorMessage(e));
    },
    onSuccess: (sent, message) => {
      setRequestId(crypto.randomUUID());
      toast.success(isRecruiter
        ? (sent.chargedTokens === 2 ? 'Conversation opened · 2 tokens charged' : 'Message sent · no additional tokens')
        : 'Message saved');
      void qc.invalidateQueries({ queryKey: qk.messages.thread(message.candidateId) });
      void qc.invalidateQueries({ queryKey: qk.tokens.all });
      void qc.invalidateQueries({ queryKey: qk.me });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.messages.all }),
  });

  const trySend = () => {
    if (!body.trim() || send.isPending) return;
    if (openingCost) setConfirmingSend(true);
    else if (active) send.mutate({ candidateId: active, body: body.trim(), requestId });
  };

  return (
    <>
      <PageHeader title="Messages" subtitle={isRecruiter ? '2 tokens once to start a recruiter–candidate conversation. Follow-up messages and candidate replies are free.' : latestList.data?.oversight ? 'Oversight is on — you can see all candidate conversations.' : 'Your conversations with candidates.'} />
      <Card className="grid min-h-[640px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-12">
        <aside className={cn('border-slate-100 flex flex-col md:col-span-4 md:border-r', active && 'hidden md:flex')}>
          <div className="space-y-3 p-4 border-b border-slate-100">
            {/* Search by candidate name */}
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by candidate name"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#F45B0B] focus:outline-none focus:ring-2 focus:ring-[#F45B0B]/20 transition-colors"
              />
            </div>

            {/* Filter pills: All, Unread, Replied, Closed */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={cn(
                  'rounded-md px-3.5 py-1 text-xs font-semibold transition-colors',
                  activeFilter === 'all'
                    ? 'bg-[#FFF2EB] text-[#F45B0B] border border-[#FDC5A7]'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('unread')}
                className={cn(
                  'rounded-md px-3.5 py-1 text-xs font-medium transition-colors',
                  activeFilter === 'unread'
                    ? 'bg-[#FFF2EB] text-[#F45B0B] border border-[#FDC5A7]'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                Unread
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('replied')}
                className={cn(
                  'rounded-md px-3.5 py-1 text-xs font-medium transition-colors',
                  activeFilter === 'replied'
                    ? 'bg-[#FFF2EB] text-[#F45B0B] border border-[#FDC5A7]'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                Replied
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('closed')}
                className={cn(
                  'rounded-md px-3.5 py-1 text-xs font-medium transition-colors',
                  activeFilter === 'closed'
                    ? 'bg-[#FFF2EB] text-[#F45B0B] border border-[#FDC5A7]'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                Closed
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {list.isLoading ? (
              <PageSkeleton />
            ) : list.isError ? (
              <EmptyState icon={MessageSquare} title="Could not load messages" text={errorMessage(list.error)} />
            ) : conversations.length ? (
              <ul className="divide-y divide-slate-100">
                {conversations.map((c) => (
                  <li key={c.candidate.id}>
                    <button
                      onClick={() => setParams({ candidate: c.candidate.id })}
                      className={cn(
                        'w-full px-4 py-3.5 text-left transition-colors hover:bg-slate-50 flex flex-col gap-1',
                        active === c.candidate.id && 'bg-[#FFF2EB]/70 border-l-4 border-l-[#F45B0B]',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-800">{c.candidate.name}</span>
                        <span className="text-[11px] text-slate-400">{fmtRelative(c.lastAt)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-slate-500">{c.lastMessage || 'No message content'}</p>
                        {c.unreadCount > 0 && (
                          <span className="rounded-full bg-[#F45B0B] px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
                {list.hasNextPage && (
                  <li className="p-3">
                    <Button variant="secondary" size="sm" className="w-full" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                      {list.isFetchingNextPage ? 'Loading…' : 'Load older conversations'}
                    </Button>
                  </li>
                )}
              </ul>
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center my-auto min-h-[300px]">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <div className="space-y-1.5 w-8">
                    <div className="h-1.5 bg-slate-300 rounded w-full" />
                    <div className="h-1.5 bg-slate-300 rounded w-4/5" />
                    <div className="h-1.5 bg-slate-300 rounded w-3/5" />
                  </div>
                </div>
                <h3 className="text-sm font-semibold text-slate-800">No conversations yet</h3>
                <p className="mt-1 text-xs text-slate-500 max-w-xs">Start one from a candidate's profile.</p>
              </div>
            )}
          </div>
        </aside>
        <section className={cn('flex flex-col md:col-span-8', !active && 'hidden md:flex')}>
          {!active ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center my-auto">
              <div className="relative mb-5 flex items-center justify-center">
                <div className="h-12 w-14 rounded-xl bg-slate-100 p-2 shadow-sm flex flex-col justify-center gap-1.5">
                  <div className="h-1.5 bg-slate-300 rounded w-4/5" />
                  <div className="h-1.5 bg-slate-300 rounded w-3/5" />
                </div>
                <div className="-ml-3 -mt-3 h-10 w-12 rounded-xl bg-[#F45B0B] p-2 shadow-sm flex flex-col justify-center gap-1">
                  <div className="h-1.5 bg-white/90 rounded w-3/4" />
                  <div className="h-1.5 bg-white/80 rounded w-1/2" />
                </div>
              </div>
              <h3 className="text-base font-semibold text-slate-900">Pick a conversation</h3>
              <p className="mt-1.5 max-w-sm text-xs text-slate-500">
                Select a candidate from the left to view and respond to their messages.
              </p>
            </div>
          ) : thread.isLoading ? (
            <div className="p-6">
              <PageSkeleton />
            </div>
          ) : thread.isError || !thread.data ? (
            <EmptyState icon={MessageSquare} title="Could not load conversation" text={thread.error ? errorMessage(thread.error) : 'Please try again.'} />
          ) : (
            <>
              <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 bg-white">
                <div>
                  <button className="mr-2 text-xs font-semibold text-[#F45B0B] hover:underline md:hidden" onClick={() => setParams({})}>
                    ← Back
                  </button>
                  <Link to={`/org/candidates/${threadCandidate?.id}`} className="text-sm font-semibold text-slate-900 hover:text-[#F45B0B] transition-colors">
                    {threadCandidate?.name}
                  </Link>
                  <p className="text-xs text-slate-500">{threadCandidate?.headline}</p>
                </div>
              </header>
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-5">
                {thread.hasNextPage && (
                  <Button variant="secondary" size="sm" disabled={thread.isFetchingNextPage} onClick={() => void thread.fetchNextPage()}>
                    {thread.isFetchingNextPage ? 'Loading…' : 'Load older messages'}
                  </Button>
                )}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      'max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm',
                      m.mine ? 'ml-auto bg-[#F45B0B] text-white' : 'bg-white text-slate-800 ring-1 ring-slate-200',
                    )}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                    <p className={cn('mt-1.5 text-[10px]', m.mine ? 'text-orange-100' : 'text-slate-400')}>
                      {m.sender} · {fmtDateTime(m.createdAt)}
                    </p>
                  </div>
                ))}
                {!messages.length && <p className="text-center text-xs text-slate-400">No messages yet — say hello.</p>}
                <div ref={bottom} />
              </div>
              {can('messages.use') && (
                <form
                  className="flex gap-2.5 border-t border-slate-100 p-4 bg-white"
                  onSubmit={(e) => {
                    e.preventDefault();
                    trySend();
                  }}
                >
                  <textarea
                    value={body}
                    onChange={(e) => { setBody(e.target.value); setRequestId(crypto.randomUUID()); }}
                    placeholder={openingCost ? 'Write your first message (2 tokens)…' : 'Write a message…'}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#F45B0B] focus:outline-none focus:ring-2 focus:ring-[#F45B0B]/20 transition-colors resize-none"
                    rows={1}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        trySend();
                      }
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!body.trim() || send.isPending}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F45B0B] hover:bg-[#d94e07] active:bg-[#bf4405] px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F45B0B]/40 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="h-4 w-4" />
                    <span>{send.isPending ? 'Sending…' : openingCost ? 'Send Message · 2 tokens' : 'Send Message'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      </Card>
      <ConfirmDialog
        open={confirmingSend}
        title="Send direct message?"
        message="This starts a conversation with the candidate. Exactly 2 tokens are charged only once; future messages and candidate replies are free."
        confirmLabel="Send Message · 2 tokens"
        loading={send.isPending}
        onClose={() => { if (!send.isPending) setConfirmingSend(false); }}
        onConfirm={() => {
          if (!send.isPending && body.trim()) {
            setConfirmingSend(false);
            if (active) send.mutate({ candidateId: active, body: body.trim(), requestId });
          }
        }}
      />
    </>
  );
}

// ---------------- notifications ----------------

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [unread, setUnread] = useState('false');
  const [page, setPage] = useState(1);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  const key = qk.notifications.list({ unread, page });
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api.page<Notification>('/org/notifications', { unread, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });

  const read = useMutation({
    mutationFn: (id: string) => api.post(`/org/notifications/${id}/read`),
    onMutate: (id) => {
      qc.setQueryData<Page<Notification>>(key, (prev) => prev && { ...prev, data: prev.data.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)) });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
  const readAll = useMutation({
    mutationFn: () => api.post('/org/notifications/read-all'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.notifications.all });
      qc.invalidateQueries({ queryKey: qk.me });
    },
  });

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <>
            {can('notifications.announce') && (
              <Button variant="secondary" icon={Megaphone} onClick={() => setAnnouncing(true)}>
                Announce
              </Button>
            )}
            <Button variant="secondary" onClick={() => setPrefsOpen(true)}>
              Preferences
            </Button>
            <Button variant="secondary" icon={CheckCheck} loading={readAll.isPending} onClick={() => readAll.mutate()}>
              Mark all read
            </Button>
          </>
        }
      />
      <div className="mb-3">
        <FilterChips value={unread} onChange={(v) => { setUnread(v); setPage(1); }} options={[{ value: 'false', label: 'All' }, { value: 'true', label: 'Unread' }]} />
      </div>
      <Card>
        {isLoading ? (
          <PageSkeleton />
        ) : data?.data.length ? (
          <ul className="divide-y divide-slate-100">
            {data.data.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => {
                    if (!n.readAt) read.mutate(n.id);
                    if (n.link) navigate(n.link);
                  }}
                  className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-slate-50"
                >
                  <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-indigo-500')} />
                  <span className="flex-1">
                    <span className={cn('block text-sm', n.readAt ? 'text-slate-600' : 'font-medium text-slate-800')}>{n.title}</span>
                    {n.body && <span className="block text-xs text-slate-500">{n.body}</span>}
                  </span>
                  <span className="text-xs text-slate-400">{fmtRelative(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Bell} title="You're all caught up" />
        )}
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      {prefsOpen && <PreferencesSheet onClose={() => setPrefsOpen(false)} />}
      {announcing && <AnnounceSheet onClose={() => setAnnouncing(false)} />}
    </>
  );
}

function PreferencesSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: qk.notifications.prefs, queryFn: () => api.get<{ types: string[]; muted: string[] }>('/org/notifications/preferences') });
  const [muted, setMuted] = useState<Set<string>>(new Set());
  useEffect(() => data && setMuted(new Set(data.muted)), [data]);
  const save = useMutation({
    mutationFn: () => api.put('/org/notifications/preferences', { mutedTypes: [...muted] }),
    onSuccess: () => {
      toast.success('Preferences saved');
      qc.invalidateQueries({ queryKey: qk.notifications.prefs });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Sheet open onClose={onClose} title="Notification preferences" footer={<Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button>}>
      <p className="mb-3 text-sm text-slate-500">Choose which in-app notifications you receive.</p>
      <div className="space-y-1.5">
        {data?.types.map((t) => (
          <label key={t} className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">
            {label(t.replace('.', ' '))}
            <input
              type="checkbox"
              className="rounded border-slate-300"
              checked={!muted.has(t)}
              onChange={() => {
                const next = new Set(muted);
                next.has(t) ? next.delete(t) : next.add(t);
                setMuted(next);
              }}
            />
          </label>
        ))}
      </div>
    </Sheet>
  );
}

function AnnounceSheet({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const send = useMutation({
    mutationFn: () => api.post<{ recipients: number }>('/org/notifications/announce', { title, body: body || undefined }),
    onSuccess: (r) => {
      toast.success(`Sent to ${r.recipients} members`);
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Sheet open onClose={onClose} title="Send announcement" footer={<Button disabled={!title.trim()} loading={send.isPending} onClick={() => send.mutate()}>Send to everyone</Button>}>
      <div className="space-y-4">
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} autoFocus />
        </Field>
        <Field label="Message">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Sheet>
  );
}

// ---------------- tasks ----------------

interface Task {
  id: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  status: 'OPEN' | 'DONE';
  assignee: string;
  assigneeId: string;
  createdBy: string;
  createdById: string;
  overdue: boolean;
}

export function TasksPage() {
  const qc = useQueryClient();
  const { me } = usePermissions();
  const [scope, setScope] = useState<'mine' | 'created'>('mine');
  const [status, setStatus] = useState<'OPEN' | 'DONE'>('OPEN');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const key = qk.tasks.list({ scope, status, page });
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => api.page<Task>('/org/tasks', { scope, status, page, limit: 30 }), placeholderData: keepPreviousData });

  const toggle = useMutation({
    mutationFn: (t: Task) => api.post(`/org/tasks/${t.id}/toggle`),
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Page<Task>>(key);
      if (prev) qc.setQueryData(key, { ...prev, data: prev.data.filter((x) => x.id !== t.id) });
      return { prev };
    },
    onError: (e, _t, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(errorMessage(e));
    },
    onSuccess: (_r, t) => toast.success(t.status === 'OPEN' ? 'Task completed' : 'Task reopened', { label: 'Undo', onClick: () => api.post(`/org/tasks/${t.id}/toggle`).then(() => qc.invalidateQueries({ queryKey: qk.tasks.all })) }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.tasks.all });
      qc.invalidateQueries({ queryKey: qk.dashboard });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/org/tasks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.tasks.all }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Tasks" subtitle="Follow-ups for you and your team." actions={<Button icon={Plus} onClick={() => setAdding(true)}>New task</Button>} />
      <div className="mb-3 flex flex-wrap gap-3">
        <FilterChips value={scope} onChange={(v) => { setScope(v); setPage(1); }} options={[{ value: 'mine', label: 'Assigned to me' }, { value: 'created', label: 'Created by me' }]} />
        <FilterChips value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'OPEN', label: 'Open' }, { value: 'DONE', label: 'Done' }]} />
      </div>
      <Card>
        {isLoading ? (
          <PageSkeleton />
        ) : data?.data.length ? (
          <ul className="divide-y divide-slate-100">
            {data.data.map((t) => (
              <li key={t.id} className="flex items-start gap-3 px-5 py-3">
                <input type="checkbox" aria-label={`Complete ${t.title}`} className="mt-1 rounded border-slate-300" checked={t.status === 'DONE'} onChange={() => toggle.mutate(t)} />
                <div className="flex-1">
                  <p className={cn('text-sm', t.status === 'DONE' ? 'text-slate-400 line-through' : 'text-slate-800')}>{t.title}</p>
                  {t.description && <p className="text-xs text-slate-500">{t.description}</p>}
                  <p className="mt-0.5 text-xs text-slate-400">
                    {scope === 'mine' ? `From ${t.createdBy}` : `For ${t.assignee}`}
                    {t.dueAt && (
                      <>
                        {' · '}
                        <span className={t.overdue ? 'font-medium text-rose-600' : ''}>Due {fmtDate(t.dueAt)}</span>
                      </>
                    )}
                  </p>
                </div>
                {t.overdue && <Badge tone="red">Overdue</Badge>}
                {t.createdById === me?.user.id && (
                  <button aria-label="Delete task" className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500" onClick={() => remove.mutate(t.id)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={ClipboardCheck} title={status === 'OPEN' ? 'Nothing to do' : 'No completed tasks'} />
        )}
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      {adding && <TaskSheet onClose={() => setAdding(false)} />}
    </>
  );
}

function TaskSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { me } = usePermissions();
  const { data: members } = useQuery({ queryKey: qk.members.options, queryFn: () => api.get<{ id: string; name: string }[]>('/org/members/options'), staleTime: STALE.reference });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [assigneeId, setAssigneeId] = useState(me?.user.id ?? '');
  const create = useMutation({
    mutationFn: () => api.post('/org/tasks', { title, description: description || undefined, dueAt: dueAt ? new Date(dueAt).toISOString() : undefined, assigneeId }),
    onSuccess: () => {
      toast.success('Task created');
      qc.invalidateQueries({ queryKey: qk.tasks.all });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Sheet open onClose={onClose} title="New task" footer={<Button disabled={!title.trim()} loading={create.isPending} onClick={() => create.mutate()}>Create</Button>}>
      <div className="space-y-4">
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus maxLength={200} />
        </Field>
        <Field label="Details">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Due">
            <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </Field>
          <Field label="Assign to">
            <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              {(members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === me?.user.id ? 'Me' : m.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Sheet>
  );
}
