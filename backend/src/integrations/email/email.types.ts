export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Stable key (e.g. "invitation:<id>"). A second send with the same key never re-delivers. */
  idempotencyKey?: string;
}

export type EmailDeliveryStatus =
  | 'SENT' // SMTP server accepted the message
  | 'QUEUED' // transient failure, retry scheduled by the outbox worker
  | 'FAILED' // permanent failure
  | 'NOT_CONFIGURED' // SMTP is not configured/enabled: nothing was sent
  | 'DUPLICATE'; // idempotency key already used (delivered=true only if the first send was accepted)

export interface EmailDeliveryResult {
  /** true ONLY when the SMTP server accepted the message. */
  delivered: boolean;
  status: EmailDeliveryStatus;
  reason?: string;
  outboxId?: string;
}

/** Compact, API-safe shape returned to clients. */
export function toEmailDeliveryDto(r: EmailDeliveryResult) {
  return {
    delivered: r.delivered,
    status: r.status,
    ...(r.reason ? { reason: r.reason } : {}),
    ...(!r.delivered ? { message: 'Email was not delivered. Share the link manually or resend later.' } : {}),
  };
}
