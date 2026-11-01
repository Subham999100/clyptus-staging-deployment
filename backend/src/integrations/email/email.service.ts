// ============================================================
// Clyptus Job Portal - Transactional Email Service (INT-01)
//
// Real SMTP delivery via nodemailer, backed by a database outbox:
//   * every message is persisted (idempotency key unique) before the first attempt
//   * the first attempt happens immediately so callers get a truthful status
//   * transient failures are retried by EmailOutboxWorker with exponential backoff
//   * success is reported ONLY when the SMTP server accepted the message
// When SMTP is not configured nothing is simulated: the result is
// { delivered: false, status: 'NOT_CONFIGURED', reason: 'EMAIL_NOT_CONFIGURED' }.
// ============================================================

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { createTransport, Transporter } from 'nodemailer';
import { PrismaService } from '../../database/prisma.service';
import { escapeHtmlWithBreaks } from './escape-html.util';
import { EmailDeliveryResult, SendEmailOptions } from './email.types';

export { SendEmailOptions, EmailDeliveryResult, EmailDeliveryStatus } from './email.types';

export const EMAIL_NOT_CONFIGURED = 'EMAIL_NOT_CONFIGURED';
export const EMAIL_MAX_ATTEMPTS_DEFAULT = 6;
const BACKOFF_BASE_MS = 60_000; // 1m, 2m, 4m, 8m, 16m ...
const BACKOFF_MAX_MS = 6 * 60 * 60 * 1000;
const CLAIM_WINDOW_MS = 3 * 60 * 1000; // a claimed row is invisible to other workers for this long
const PURGED_BODY = '[purged after terminal state]';

const TRANSIENT_NODE_CODES = new Set([
  'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNRESET', 'ECONNREFUSED', 'EDNS', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE', 'ETIMEOUT',
]);

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transport: Transporter | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    if (this.isConfigured()) {
      this.logger.log(`Email service ready (SMTP host configured, sender ${this.fromAddress()})`);
    } else {
      const env = this.configService.get<string>('NODE_ENV');
      const msg =
        'Email delivery is NOT configured (set EMAIL_ENABLED!=false, SMTP_HOST and EMAIL_FROM). Emails will NOT be sent; callers receive status NOT_CONFIGURED.';
      if (env === 'production' || env === 'staging') this.logger.error(msg);
      else this.logger.warn(msg);
    }
  }

  // ---------------- configuration ----------------

  isConfigured(): boolean {
    const enabled = (this.configService.get<string>('EMAIL_ENABLED') ?? 'true').toLowerCase() !== 'false';
    const host = (this.configService.get<string>('SMTP_HOST') || '').trim();
    const from = (this.configService.get<string>('EMAIL_FROM') || '').trim();
    return enabled && !!host && !!from;
  }

  get maxAttempts(): number {
    const n = Number(this.configService.get<string>('EMAIL_MAX_ATTEMPTS'));
    return Number.isInteger(n) && n > 0 ? n : EMAIL_MAX_ATTEMPTS_DEFAULT;
  }

  private fromAddress(): string {
    const from = (this.configService.get<string>('EMAIL_FROM') || '').trim();
    const name = (this.configService.get<string>('EMAIL_FROM_NAME') || '').trim().replace(/[\r\n"<>]/g, '');
    return name ? `"${name}" <${from}>` : from;
  }

  private getTransport(): Transporter {
    if (this.transport) return this.transport;
    const port = Number(this.configService.get<string>('SMTP_PORT')) || 587;
    const secureRaw = this.configService.get<string>('SMTP_SECURE');
    const secure = secureRaw !== undefined && secureRaw !== '' ? String(secureRaw).toLowerCase() === 'true' : port === 465;
    const user = this.configService.get<string>('SMTP_USER');
    const pass = this.configService.get<string>('SMTP_PASSWORD');
    this.transport = createTransport({
      host: (this.configService.get<string>('SMTP_HOST') || '').trim(),
      port,
      secure,
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    return this.transport;
  }

  // ---------------- public API ----------------

  /**
   * Backward-compatible API. Resolves true ONLY when the SMTP server accepted the message.
   * Never throws; use send() to learn why a message was not delivered.
   */
  async sendMail(options: SendEmailOptions): Promise<boolean> {
    return (await this.send(options)).delivered;
  }

  /** Persists to the outbox, attempts delivery immediately, and reports a truthful status. */
  async send(options: SendEmailOptions): Promise<EmailDeliveryResult> {
    if (!this.isConfigured()) {
      this.logger.warn(`Email NOT sent (EMAIL_NOT_CONFIGURED) subject="${this.safeSubject(options.subject)}"`);
      return { delivered: false, status: 'NOT_CONFIGURED', reason: EMAIL_NOT_CONFIGURED };
    }

    const idempotencyKey = options.idempotencyKey || `adhoc:${randomUUID()}`;
    let outboxId: string;
    try {
      const row = await this.prisma.emailOutbox.create({
        data: {
          idempotencyKey,
          to: options.to,
          subject: this.safeSubject(options.subject),
          html: options.html,
          text: options.text ?? null,
        },
        select: { id: true },
      });
      outboxId = row.id;
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return this.duplicateResult(idempotencyKey);
      }
      // Outbox unavailable: attempt a single direct send so the caller still gets the truth (no retry).
      this.logger.error(`Email outbox unavailable (${this.sanitizeError(err).slice(0, 120)}); sending directly without retry`);
      return this.directSend(options);
    }
    return this.attempt(outboxId);
  }

  async sendPlatformSecurityAlert(subject: string, details: string): Promise<boolean> {
    const recipient = this.configService.get<string>('SECURITY_ALERT_EMAIL', 'security@clyptus.platform');
    return this.sendMail({
      to: recipient,
      subject: `[SECURITY ALERT] ${subject}`,
      html: `<div style="font-family: sans-serif; color: #111;"><h2>Platform Security Alert</h2><p>${escapeHtmlWithBreaks(details)}</p></div>`,
    });
  }

  // ---------------- outbox processing ----------------

  /** Ids of PENDING rows that are due. */
  async findDueOutboxIds(limit: number, now = new Date()): Promise<string[]> {
    const rows = await this.prisma.emailOutbox.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /**
   * Claims the row atomically (so only one instance sends it) and attempts delivery.
   * A claimed row stays invisible for CLAIM_WINDOW_MS, which also recovers rows whose worker crashed.
   */
  async attempt(outboxId: string): Promise<EmailDeliveryResult> {
    const now = new Date();
    const claimed = await this.prisma.emailOutbox.updateMany({
      where: { id: outboxId, status: 'PENDING', nextAttemptAt: { lte: now } },
      data: { nextAttemptAt: new Date(now.getTime() + CLAIM_WINDOW_MS), attempts: { increment: 1 } },
    });
    if (claimed.count === 0) {
      const existing = await this.prisma.emailOutbox.findUnique({ where: { id: outboxId } });
      return this.resultFromRow(existing);
    }
    const row = await this.prisma.emailOutbox.findUnique({ where: { id: outboxId } });
    if (!row) return { delivered: false, status: 'FAILED', reason: 'OUTBOX_ROW_MISSING' };

    try {
      const info = await this.getTransport().sendMail({
        from: this.fromAddress(),
        to: row.to,
        subject: row.subject,
        html: row.html,
        text: row.text ?? undefined,
      });
      if (!this.recipientAccepted(info, row.to)) {
        // SMTP did not accept the recipient: permanent, never report success.
        return this.fail(row, new Error('Recipient rejected by SMTP server'), false);
      }
      await this.prisma.emailOutbox.update({
        where: { id: row.id },
        data: {
          status: 'SENT',
          sentAt: new Date(),
          providerMessageId: info?.messageId ? String(info.messageId).slice(0, 255) : null,
          lastError: null,
          html: PURGED_BODY,
          text: null,
        },
      });
      return { delivered: true, status: 'SENT', outboxId: row.id };
    } catch (err: any) {
      return this.fail(row, err, this.isTransient(err));
    }
  }

  private recipientAccepted(info: any, to: string): boolean {
    const accepted: string[] = (info?.accepted || []).map((a: any) =>
      String(typeof a === 'string' ? a : a?.address || '').toLowerCase(),
    );
    return accepted.includes(to.toLowerCase());
  }

  private async fail(
    row: { id: string; attempts: number },
    err: unknown,
    transient: boolean,
  ): Promise<EmailDeliveryResult> {
    const message = this.sanitizeError(err);
    const exhausted = row.attempts >= this.maxAttempts;
    if (transient && !exhausted) {
      await this.prisma.emailOutbox.update({
        where: { id: row.id },
        data: { lastError: message, nextAttemptAt: new Date(Date.now() + this.backoffMs(row.attempts)) },
      });
      this.logger.warn(`Email ${row.id} transient failure (attempt ${row.attempts}), will retry`);
      return { delivered: false, status: 'QUEUED', reason: 'TRANSIENT_FAILURE_RETRY_SCHEDULED', outboxId: row.id };
    }
    await this.prisma.emailOutbox.update({
      where: { id: row.id },
      data: { status: 'FAILED', lastError: message, html: PURGED_BODY, text: null },
    });
    this.logger.error(`Email ${row.id} permanently failed after ${row.attempts} attempt(s)`);
    return {
      delivered: false,
      status: 'FAILED',
      reason: transient ? 'RETRIES_EXHAUSTED' : 'PERMANENT_FAILURE',
      outboxId: row.id,
    };
  }

  backoffMs(attempts: number): number {
    return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_MAX_MS);
  }

  isTransient(err: any): boolean {
    const responseCode = Number(err?.responseCode);
    if (responseCode >= 400 && responseCode < 500) return true;
    if (responseCode >= 500) return false;
    if (err?.code && TRANSIENT_NODE_CODES.has(String(err.code))) return true;
    // EAUTH, EENVELOPE etc are permanent configuration/recipient problems.
    return false;
  }

  // ---------------- helpers ----------------

  private async duplicateResult(key: string): Promise<EmailDeliveryResult> {
    const row = await this.prisma.emailOutbox.findUnique({ where: { idempotencyKey: key } });
    return this.resultFromRow(row);
  }

  private resultFromRow(row: { id: string; status: string } | null): EmailDeliveryResult {
    if (!row) return { delivered: false, status: 'FAILED', reason: 'OUTBOX_ROW_MISSING' };
    if (row.status === 'SENT') return { delivered: true, status: 'DUPLICATE', reason: 'ALREADY_SENT', outboxId: row.id };
    if (row.status === 'FAILED') return { delivered: false, status: 'FAILED', reason: 'PREVIOUS_ATTEMPT_FAILED', outboxId: row.id };
    return { delivered: false, status: 'QUEUED', reason: 'ALREADY_QUEUED', outboxId: row.id };
  }

  private async directSend(options: SendEmailOptions): Promise<EmailDeliveryResult> {
    try {
      const info = await this.getTransport().sendMail({
        from: this.fromAddress(),
        to: options.to,
        subject: this.safeSubject(options.subject),
        html: options.html,
        text: options.text,
      });
      return this.recipientAccepted(info, options.to)
        ? { delivered: true, status: 'SENT' }
        : { delivered: false, status: 'FAILED', reason: 'PERMANENT_FAILURE' };
    } catch (err) {
      return {
        delivered: false,
        status: 'FAILED',
        reason: this.isTransient(err) ? 'TRANSIENT_FAILURE_NO_RETRY' : 'PERMANENT_FAILURE',
      };
    }
  }

  private safeSubject(subject: string): string {
    return String(subject ?? '').replace(/[\r\n]+/g, ' ').slice(0, 300);
  }

  /** Short error summary with credentials removed; never includes message bodies. */
  sanitizeError(err: unknown): string {
    const e: any = err || {};
    let msg = `${e.code ? `[${e.code}] ` : ''}${e.responseCode ? `${e.responseCode} ` : ''}${e.message || String(err)}`;
    for (const secret of [this.configService.get<string>('SMTP_PASSWORD'), this.configService.get<string>('SMTP_USER')]) {
      if (secret && secret.length >= 3) msg = msg.split(secret).join('[redacted]');
    }
    msg = msg.replace(/(token=)[^\s&"']+/gi, '$1[redacted]').replace(/\s+/g, ' ');
    return msg.slice(0, 500);
  }
}
