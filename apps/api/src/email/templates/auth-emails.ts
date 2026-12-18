import { withArticle } from '@hamcomms/shared';
import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

const button = (href: string, label: string) =>
  `<p style="margin:20px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#FFB000;color:#140E00;font-family:'Chakra Petch',Arial,sans-serif;font-weight:700;letter-spacing:1px;text-transform:uppercase;text-decoration:none;padding:12px 20px;border-radius:4px">${escapeHtml(label)}</a></p>`;

const formatDate = (date: Date) =>
  date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });

interface InvitationEmailData {
  organizationName: string;
  roleLabel: string;
  inviterName: string | null;
  acceptUrl: string;
  expiresAt: Date;
  /** FR-4.20: the event they're also invited to work, if any. */
  eventName?: string;
  /** FR-3.13: the group they join on accepting, if any. */
  groupName?: string;
}

/** FR-3.3: the invitation, with a single-use link. */
export function invitationEmail(data: InvitationEmailData): RenderedEmail {
  const who = data.inviterName ? `${data.inviterName} has invited you` : 'You have been invited';
  const subject = `You're invited to ${data.organizationName} on HamComms`;
  const intro = data.groupName
    ? `${who} to join ${data.organizationName} on HamComms as ${withArticle(data.roleLabel)}, and the group ${data.groupName}. You'll be a member of the group as soon as you accept.`
    : data.eventName
      ? `${who} to join ${data.organizationName} on HamComms as ${withArticle(data.roleLabel)}, to help with communications at ${data.eventName}. Once you've joined, you'll find the event under Events and can ask to work it.`
      : `${who} to join ${data.organizationName} on HamComms as ${withArticle(data.roleLabel)}.`;
  const expiry = `This link works once and expires on ${formatDate(data.expiresAt)}.`;
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0">Use the button below to set your password and complete your profile.</p>
${button(data.acceptUrl, 'Accept invitation')}
<p style="margin:0;font-size:14px;color:#4A3A1C">${escapeHtml(expiry)} If you weren't expecting this, you can ignore it.</p>`,
    }),
    text: `${intro}\n\nAccept the invitation and set your password:\n${data.acceptUrl}\n\n${expiry} If you weren't expecting this, you can ignore it.\n`,
  };
}

/** FR-2.5: password reset link. */
export function passwordResetEmail({
  resetUrl,
  expiresInMinutes,
}: {
  resetUrl: string;
  expiresInMinutes: number;
}): RenderedEmail {
  const subject = 'Reset your HamComms password';
  const expiry = `The link works once and expires in ${expiresInMinutes} minutes.`;
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0">Someone asked to reset the password for your HamComms account. If it was you, choose a new password:</p>
${button(resetUrl, 'Reset password')}
<p style="margin:0;font-size:14px;color:#4A3A1C">${escapeHtml(expiry)} If you didn't ask for this, ignore this email; your password won't change.</p>`,
    }),
    text: `Someone asked to reset the password for your HamComms account. If it was you, choose a new password:\n${resetUrl}\n\n${expiry} If you didn't ask for this, ignore this email; your password won't change.\n`,
  };
}

/** FR-7.5: confirms a new sign-in email; sent to the new address. */
export function emailChangeConfirmEmail({
  confirmUrl,
  newEmail,
  expiresInHours,
}: {
  confirmUrl: string;
  newEmail: string;
  expiresInHours: number;
}): RenderedEmail {
  const subject = 'Confirm your new HamComms sign-in email';
  const intro = `Someone asked to use ${newEmail} to sign in to their HamComms account.`;
  const expiry = `The link works once and expires in ${expiresInHours} hours.`;
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0">If it was you, confirm the change. You'll sign in with this address from then on.</p>
${button(confirmUrl, 'Confirm email address')}
<p style="margin:0;font-size:14px;color:#4A3A1C">${escapeHtml(expiry)} If you didn't ask for this, ignore this email; nothing will change.</p>`,
    }),
    text: `${intro}\n\nIf it was you, confirm the change. You'll sign in with this address from then on:\n${confirmUrl}\n\n${expiry} If you didn't ask for this, ignore this email; nothing will change.\n`,
  };
}

/** FR-7.5: tells the current address about a requested change. No link, so it can't be misused. */
export function emailChangeNoticeEmail({ newEmail }: { newEmail: string }): RenderedEmail {
  const subject = 'Your HamComms sign-in email is being changed';
  const intro = `Someone signed in to your HamComms account and asked to change its sign-in email to ${newEmail}. The change happens only when the link sent to that address is used.`;
  const advice =
    "If this was you, there's nothing to do here. If it wasn't, change your password now and tell one of your organization's Administrators.";
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0">${escapeHtml(advice)}</p>`,
    }),
    text: `${intro}\n\n${advice}\n`,
  };
}

/** FR-2.9: an Administrator turned off someone's two-step sign-in. */
export function twoStepResetEmail(): RenderedEmail {
  const subject = 'Two-step sign-in was turned off on your HamComms account';
  const intro =
    'An Administrator turned off two-step sign-in on your HamComms account, usually because a phone or security key was lost. You were signed out everywhere.';
  const advice =
    "Sign in with your password and set up two-step sign-in again from your profile. If you didn't ask for this, change your password and tell one of your organization's Administrators.";
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0">${escapeHtml(advice)}</p>`,
    }),
    text: `${intro}\n\n${advice}\n`,
  };
}
