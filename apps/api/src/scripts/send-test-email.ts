// `pnpm email:test [address]` (`hamcomms send-test-email` in the image): send a
// test email straight through the configured SMTP server and print what the
// server said, so a wrong host, port, sender or token shows up at once.
// In development it arrives in Mailpit: http://localhost:8025
import { loadConfig, loadDotEnv } from '../config.ts';
import { createSmtpMailer, describeSendError } from '../email/mailer.ts';
import { testEmail } from '../email/templates/test-email.ts';

loadDotEnv();
const config = loadConfig();
const to = process.argv[2] ?? 'test@hamcomms.local';

console.log(
  `Sending a test email to ${to} through ${config.SMTP_HOST}:${config.SMTP_PORT}` +
    ` (${config.SMTP_SECURE ? 'TLS from the start' : 'STARTTLS'}), from ${config.SMTP_FROM}…`,
);
try {
  await createSmtpMailer(config).send({
    to,
    ...testEmail({ appUrl: config.APP_URL, sentAt: new Date() }),
  });
  console.log(
    "The mail server accepted it. If it doesn't arrive, check spam, and the provider's log.",
  );
} catch (error) {
  console.error('The mail server refused it:');
  console.error(describeSendError(error));
  process.exit(1);
}
