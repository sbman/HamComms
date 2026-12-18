import nodemailer from 'nodemailer';
import type { Config } from '../config.ts';
import type { RenderedEmail } from './templates/layout.ts';

export interface EmailMessage extends RenderedEmail {
  to: string;
  /** Where replies go, e.g. the Coordinator who wrote an event message. */
  replyTo?: string;
}

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

/**
 * What went wrong when sending, for the log: the mail server's error code and
 * reply, never the password or the message itself.
 */
export function describeSendError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { message: String(error) };
  const e = error as Error & {
    code?: string;
    command?: string;
    responseCode?: number;
    response?: string;
  };
  return {
    message: e.message,
    ...(e.code ? { code: e.code } : {}),
    ...(e.command ? { command: e.command } : {}),
    ...(e.responseCode ? { responseCode: e.responseCode } : {}),
    ...(e.response ? { response: e.response } : {}),
  };
}

/** Sends email over SMTP, so any email provider works (TR-6.1). */
export function createSmtpMailer(config: Config): Mailer {
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    ...(config.SMTP_USER ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } } : {}),
  });

  return {
    async send(message) {
      await transport.sendMail({ from: config.SMTP_FROM, ...message });
    },
  };
}
