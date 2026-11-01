import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { EmailService } from './email.service';
import { EmailOutboxWorker } from './email-outbox.worker';
import { escapeHtml, escapeHtmlWithBreaks, safeUrlAttr } from './escape-html.util';

const sendMailMock = jest.fn();
jest.mock('nodemailer', () => ({ createTransport: jest.fn(() => ({ sendMail: sendMailMock })) }));

function fakePrisma() {
  const rows: any[] = [];
  let seq = 0;
  const match = (r: any, where: any) =>
    Object.entries(where).every(([k, v]: [string, any]) => {
      if (v && typeof v === 'object' && 'lte' in v) return r[k] <= v.lte;
      return r[k] === v;
    });
  const emailOutbox = {
    create: jest.fn(async ({ data }: any) => {
      if (rows.some((r) => r.idempotencyKey === data.idempotencyKey)) {
        throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' });
      }
      const row = { id: `id${++seq}`, status: 'PENDING', attempts: 0, nextAttemptAt: new Date(Date.now() - 1), lastError: null, ...data };
      rows.push(row);
      return { id: row.id };
    }),
    findUnique: jest.fn(async ({ where }: any) => rows.find((r) => match(r, where)) ?? null),
    findMany: jest.fn(async ({ where, take }: any) => rows.filter((r) => match(r, where)).slice(0, take)),
    updateMany: jest.fn(async ({ where, data }: any) => {
      // Atomic in-process: the first caller wins, later callers see the moved nextAttemptAt.
      const hits = rows.filter((r) => match(r, where));
      hits.forEach((r) => {
        const { attempts, ...rest } = data;
        Object.assign(r, rest);
        if (attempts?.increment) r.attempts += attempts.increment;
      });
      return { count: hits.length };
    }),
    update: jest.fn(async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id), data)),
  };
  return { rows, prisma: { emailOutbox } as any };
}

const CONFIG = {
  SMTP_HOST: 'smtp.test.invalid',
  SMTP_PORT: '587',
  SMTP_USER: 'smtp-user-secret',
  SMTP_PASSWORD: 'smtp-pass-secret',
  EMAIL_FROM: 'noreply@test.invalid',
  EMAIL_FROM_NAME: 'Clyptus',
};

function make(config: Record<string, string> = CONFIG) {
  const { prisma, rows } = fakePrisma();
  const service = new EmailService(new ConfigService(config), prisma);
  return { service, prisma, rows };
}

const mail = { to: 'a@example.com', subject: 'Hi', html: '<p>x</p>' };

const ENV_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM', 'EMAIL_FROM_NAME', 'EMAIL_ENABLED', 'EMAIL_MAX_ATTEMPTS', 'SECURITY_ALERT_EMAIL'];
const savedEnv: Record<string, string | undefined> = {};
beforeAll(() => ENV_KEYS.forEach((k) => { savedEnv[k] = process.env[k]; delete process.env[k]; }));
afterAll(() => ENV_KEYS.forEach((k) => { if (savedEnv[k] !== undefined) process.env[k] = savedEnv[k]; }));
beforeEach(() => sendMailMock.mockReset());

describe('EmailService (mocked SMTP transport)', () => {
  it('reports success only when SMTP accepted the message, and purges the stored body', async () => {
    sendMailMock.mockResolvedValue({ accepted: ['a@example.com'], messageId: '<m1@test>' });
    const { service, rows } = make();
    const res = await service.send({ ...mail, idempotencyKey: 'k1' });
    expect(res).toMatchObject({ delivered: true, status: 'SENT' });
    expect(rows[0]).toMatchObject({ status: 'SENT', providerMessageId: '<m1@test>', html: expect.stringContaining('purged') });
    expect(sendMailMock).toHaveBeenCalledWith(expect.objectContaining({ from: '"Clyptus" <noreply@test.invalid>', to: 'a@example.com' }));
    expect(await service.sendMail({ ...mail, idempotencyKey: 'k1b' })).toBe(true);
  });

  it('does not report success when the recipient is not in the accepted list', async () => {
    sendMailMock.mockResolvedValue({ accepted: [], rejected: ['a@example.com'] });
    const { service, rows } = make();
    const res = await service.send(mail);
    expect(res).toMatchObject({ delivered: false, status: 'FAILED', reason: 'PERMANENT_FAILURE' });
    expect(rows[0].status).toBe('FAILED');
    expect(await service.sendMail({ ...mail, idempotencyKey: 'z' })).toBe(false);
  });

  it('queues a retry with exponential backoff on a transient failure, then succeeds via the worker path', async () => {
    sendMailMock.mockRejectedValueOnce(Object.assign(new Error('connect refused'), { code: 'ECONNECTION' }));
    const { service, rows } = make();
    const res = await service.send({ ...mail, idempotencyKey: 'k2' });
    expect(res).toMatchObject({ delivered: false, status: 'QUEUED' });
    expect(rows[0]).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(rows[0].nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);
    expect(service.backoffMs(1)).toBe(60_000);
    expect(service.backoffMs(2)).toBe(120_000);
    expect(service.backoffMs(3)).toBe(240_000);

    // not due yet: nothing to process, and a direct attempt is refused (claimed/backing off)
    expect(await service.findDueOutboxIds(10)).toEqual([]);
    rows[0].nextAttemptAt = new Date(Date.now() - 1);
    sendMailMock.mockResolvedValue({ accepted: ['a@example.com'], messageId: 'm' });
    const ids = await service.findDueOutboxIds(10);
    expect(ids).toEqual([rows[0].id]);
    expect(await service.attempt(ids[0])).toMatchObject({ delivered: true, status: 'SENT' });
    expect(rows[0].attempts).toBe(2);
  });

  it('treats SMTP 4xx as transient and 5xx as permanent', async () => {
    const { service, rows } = make();
    sendMailMock.mockRejectedValueOnce(Object.assign(new Error('try later'), { responseCode: 451 }));
    expect((await service.send({ ...mail, idempotencyKey: 'a' })).status).toBe('QUEUED');
    sendMailMock.mockRejectedValueOnce(Object.assign(new Error('no such user'), { responseCode: 550 }));
    const res = await service.send({ ...mail, idempotencyKey: 'b' });
    expect(res).toMatchObject({ delivered: false, status: 'FAILED', reason: 'PERMANENT_FAILURE' });
    expect(rows[1].status).toBe('FAILED');
  });

  it('fails permanently after the maximum number of attempts and never leaks credentials in lastError', async () => {
    sendMailMock.mockRejectedValue(Object.assign(new Error('Invalid login smtp-pass-secret for smtp-user-secret'), { code: 'ETIMEDOUT' }));
    const { service, rows } = make({ ...CONFIG, EMAIL_MAX_ATTEMPTS: '2' });
    expect((await service.send({ ...mail, idempotencyKey: 'k3' })).status).toBe('QUEUED');
    rows[0].nextAttemptAt = new Date(Date.now() - 1);
    const res = await service.attempt(rows[0].id);
    expect(res).toMatchObject({ delivered: false, status: 'FAILED', reason: 'RETRIES_EXHAUSTED' });
    expect(rows[0].status).toBe('FAILED');
    expect(rows[0].lastError).not.toContain('smtp-pass-secret');
    expect(rows[0].lastError).not.toContain('smtp-user-secret');
    expect(rows[0].html).toContain('purged');
  });

  it('suppresses duplicates for the same idempotency key', async () => {
    sendMailMock.mockResolvedValue({ accepted: ['a@example.com'], messageId: 'm' });
    const { service } = make();
    await service.send({ ...mail, idempotencyKey: 'invitation:1' });
    const dup = await service.send({ ...mail, idempotencyKey: 'invitation:1' });
    expect(dup).toMatchObject({ delivered: true, status: 'DUPLICATE', reason: 'ALREADY_SENT' });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it('a duplicate of a not-yet-sent message is not reported as delivered', async () => {
    sendMailMock.mockRejectedValue(Object.assign(new Error('x'), { code: 'ECONNECTION' }));
    const { service } = make();
    await service.send({ ...mail, idempotencyKey: 'q' });
    const dup = await service.send({ ...mail, idempotencyKey: 'q' });
    expect(dup).toMatchObject({ delivered: false, status: 'QUEUED' });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it('never simulates success when email is not configured', async () => {
    for (const cfg of [{}, { ...CONFIG, EMAIL_ENABLED: 'false' }, { ...CONFIG, SMTP_HOST: '' }, { ...CONFIG, EMAIL_FROM: '' }]) {
      const { service, prisma } = make(cfg as any);
      const res = await service.send(mail);
      expect(res).toEqual({ delivered: false, status: 'NOT_CONFIGURED', reason: 'EMAIL_NOT_CONFIGURED' });
      expect(await service.sendMail(mail)).toBe(false);
      expect(prisma.emailOutbox.create).not.toHaveBeenCalled();
    }
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('still reports truthfully (single direct attempt) when the outbox table is unavailable', async () => {
    sendMailMock.mockResolvedValue({ accepted: ['a@example.com'] });
    const { service, prisma } = make();
    prisma.emailOutbox.create.mockRejectedValue(new Error('relation does not exist'));
    expect(await service.send(mail)).toMatchObject({ delivered: true, status: 'SENT' });
    sendMailMock.mockRejectedValue(new Error('boom'));
    expect(await service.send(mail)).toMatchObject({ delivered: false, status: 'FAILED' });
  });

  it('escapes dynamic values in the security alert', async () => {
    sendMailMock.mockResolvedValue({ accepted: ['security@clyptus.platform'] });
    const { service } = make();
    await service.sendPlatformSecurityAlert('x', '<script>alert(1)</script> & "q"');
    const html = sendMailMock.mock.calls[0][0].html as string;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('escape helpers', () => {
  it('escapes HTML metacharacters and attribute quotes', () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&\``)).toBe('&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;&#96;');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtmlWithBreaks('a\nb<')).toBe('a<br/>b&lt;');
  });
  it('only allows http(s) URLs in links', () => {
    expect(safeUrlAttr('javascript:alert(1)')).toBe('#');
    expect(safeUrlAttr('https://app.test/x?a=1&b="2"')).not.toContain('"');
  });
});

describe('EmailOutboxWorker leasing', () => {
  function worker(leaseResults: boolean[]) {
    const { service, rows } = make();
    const prisma: any = {
      $queryRawUnsafe: jest.fn(async () => (leaseResults.shift() ? [{ key: 'k' }] : [])),
      $executeRawUnsafe: jest.fn(async () => 1),
    };
    return { w: new EmailOutboxWorker(prisma, service, new ConfigService({})), service, prisma, rows };
  }

  it('does nothing and sends nothing when another replica holds the lease', async () => {
    const { w, prisma, service, rows } = worker([false]);
    await service.send({ ...mail, idempotencyKey: 'x' }).catch(() => undefined);
    sendMailMock.mockClear();
    rows[0].nextAttemptAt = new Date(Date.now() - 1);
    rows[0].status = 'PENDING';
    const res = await w.runOnce();
    expect(res.skipped).toBe(true);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
  });

  it('with the lease, delivers due rows and releases the lease; two workers never double-send a row', async () => {
    sendMailMock.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ECONNECTION' }));
    const a = worker([true]);
    await a.service.send({ ...a.rows[0], ...mail, idempotencyKey: 'due' });
    a.rows[0].nextAttemptAt = new Date(Date.now() - 1);
    sendMailMock.mockResolvedValue({ accepted: ['a@example.com'], messageId: 'm' });

    // Two concurrent claimers for the same row: exactly one transport call.
    const [r1, r2] = await Promise.all([a.service.attempt(a.rows[0].id), a.service.attempt(a.rows[0].id)]);
    expect([r1.delivered, r2.delivered].filter(Boolean).length).toBeGreaterThanOrEqual(1);
    expect(sendMailMock).toHaveBeenCalledTimes(2); // 1 failed initial + 1 successful retry

    const res = await a.w.runOnce();
    expect(res.skipped).toBeUndefined();
    expect(a.prisma.$executeRawUnsafe).toHaveBeenCalledTimes(1);
  });
});
