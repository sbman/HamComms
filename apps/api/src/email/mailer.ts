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
