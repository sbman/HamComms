# HamComms — Administrator Guide

A short guide for the people who run HamComms. Everything here is under **Administration** in the side menu. On a phone, these links are on the **Profile** page.

## The In-App User Guide

HamComms has a fuller guide built in, for Administrators and Event Administrators. Open it whole from **Help** in the side menu, or press **Help** in the top bar to open the section about the page you're on. It opens in a new tab, so you don't lose your place.

## The Roles

| Role | Can |
|---|---|
| **Operator** | Keep a profile and gear list, find events and ask to work them, join groups, see their assignments, write after-action reports |
| **Event Coordinator** (per event) | Everything an Operator can, plus run that event: details, stations, frequencies, requests, staffing, schedule, messages. They can also invite Event Organizers for it |
| **Event Organizer** (per event, read-only) | See their event, its coverage and its team. They don't see requests or after-action reports |
| **Event Administrator** | A member who upgraded their account (two-step sign-in and the agreement). Creates events and runs the ones they own; creates groups and manages them as Group Manager. No rights over other people's events |
| **Administrator** | Runs HamComms: the pages in this guide. Also has every Event Administrator right, without upgrading. Sees every event, but doesn't edit someone else's |

Someone can be a Coordinator of one event and an ordinary Operator in another.

## Getting Started

1. The first Administrator gets an invitation link from whoever set up the server (`hamcomms invite-admin`). Open it, accept the terms of use, choose a password and fill in your profile.
2. On **Profile**, set up **two-step sign-in**: an authenticator app on your phone, a security key such as a YubiKey, or both. Keep the recovery codes somewhere safe. Administrators must use it: until you do, you have only Operator rights.
3. On **Settings**, fill in:
   - the organization's name and logo;
   - the default time zone for new events;
   - T-shirt sizes;
   - how long invitations last, and the weekly invitation limits;
   - the inactivity sign-out time;
   - how long reports stay editable;
   - the retention periods (archive after 12 months, remove after 5 years, dormant accounts after 3 years, audit log 3 years, 30 days' notice).
4. Publish the reviewed **Terms of use** and **Privacy policy**, and check the **Event Administrator agreement** (all under Administration). Members accept the terms when they join, and again when you publish a new version.
5. Check the **Event types** and **Gear categories**.
6. Invite a **second Administrator**, so HamComms never depends on one person.

## Everyday Tasks

**Inviting people (Invitations).** Choose the role (Operator or Administrator; Event Organizers are invited by the managers of their events), and for an Event Organizer, their events. The person gets an email with a link that works once.
- Members can invite Operators too, once their account is 14 days old, within a weekly limit. Event managers and Group Managers invite new people to their events and groups.
- If the email didn't arrive, resend it from the invitation list.
- Unused invitations expire after the number of days in Settings.

**Requests to join.** People without an account can ask for an invitation from the sign-in page. A U.S. callsign whose licence matches the name is approved automatically; otherwise a member they name can vouch for them. Everything else comes to **Requests to join** for you to approve or decline, with each check recorded in the audit log.

**Events.** Events are run by their **Event Administrators**, each running only the events they own (or their groups own). An Event Administrator creates an event from **Events**, or copies last year's, and appoints its Coordinators from the event's page.
- Only the event's Event Administrator can cancel an event, or un-cancel it.
- When an event is over, mark it **Completed**, so it counts in people's participation history.
- Administrators can open anyone's event read-only. From the event's page they can **suspend** it (hidden from everyone but its managers, with a reason emailed to its Event Administrator) or **transfer** it to another Event Administrator, who must accept. Events whose Event Administrator gave up the role, or had it removed, are read-only until transferred.

**People (Users and Operators).**
- **Users:** make someone an Administrator or remove the role; remove someone's Event Administrator role (with a reason emailed to them); deactivate an account; or reset two-step sign-in for someone who lost their phone or security key and their recovery codes. A reset removes their authenticator app, security keys and recovery codes, signs them out everywhere and emails them.
- **Removing the Event Administrator role** stands until you lift it: they can't simply upgrade again. **Allow Event Admin** on **Users** lets them upgrade again (they accept the agreement themselves).
- **Sign-in emails:** people change their own on **Profile**; the change happens when they use the link sent to the new address, and the old address is told. Changing someone's email on their **Operators** page takes effect at once, with no link, and cancels links sent to the old address.
- **Operators:** everyone's profiles, gear and history.
- HamComms won't let you remove the last active Administrator.

**Groups and club applications.** Event Administrators create groups (teams) and can ask for one to be shown as a verified club. Before approving, confirm with the club's representative, using contact details from an independent public source such as the club's own website; **Ask the club** emails them a link to confirm or deny (it works once, for 30 days). Record how you confirmed it, then approve, or decline with a reason. You can later remove a group's club status, and suspend or delete any group from its page.

**Reports from members.** Members can report an event, a group or another member. You're emailed; deal with each report and mark it resolved.

**Retention.** HamComms never archives, removes or closes anything by itself. **Retention** lists what's due under the periods in Settings:
- events due for archiving, and archived events due for removal (removal deletes the event and its files for good; operators keep a short history entry);
- events kept for reference, with the reason;
- dormant accounts due for closing.

Removal and closing wait until a notice has been emailed 30 days earlier (sent automatically each night). A monthly summary email tells you when anything is due.

**Usage.** **Usage** shows how much of the hosting plans HamComms uses (database, file storage, emails this month), each against a limit you set in **Settings**; past the warning level a figure turns red and you're emailed once that month. CPU, memory and bandwidth are in Render's dashboard.

**Archive.** Old events, accounts and reports can be archived. Archived things disappear from everyday lists but are kept in full, and can be restored from **Archive**. Event Administrators archive their own events from their own Archive.

**Audit log.** A record of every change to events, stations, assignments, invitations, accounts, roles, reports, settings and agreements, and of every step in deciding a request to join: who made it, when, and what changed. Nobody can edit it. Event Administrators see the entries for their own events and groups. Entries older than the audit period are removed by `hamcomms purge-audit` (see [Deployment.md](Deployment.md) §7).

**Agreements and policies.** The Event Administrator agreement, the terms of use and the privacy policy are versioned texts. Publishing a new version asks everyone concerned to accept it before they continue.

**Exports.** Operators, events and assignments can be downloaded as CSV files, archived records included. Event Administrators download their own events' files from each event's Overview.

## Role Preview

**Role preview** shows HamComms as an Operator, Event Coordinator, Event Organizer, Event Administrator or another Administrator sees it. Use it to check what people can see, or to help someone who is stuck.

- **Live data:** the real events and people, through your own account with only that role's rights.
- **Sample data:** made-up people, groups, clubs and events of several kinds, so you can try anything without touching real records.

A preview is read-only. A banner on every page shows that you are previewing; choose **End preview** to go back.

## If Something Goes Wrong

| Situation | What to do |
|---|---|
| Someone forgot their password | They use **Forgot your password?** on the sign-in page; the reset link works once |
| Someone lost their authenticator app or security key | If they have another method (an app or a second key) or a recovery code, they sign in with that and remove the lost one on **Profile**. Otherwise, reset their two-step sign-in on **Users** |
| Someone can no longer reach their sign-in email | Change it for them on their **Operators** page; they can't confirm a link sent to an address they can't read |
| Someone is locked out after wrong passwords or codes | The lock lifts by itself after 15 minutes |
| Someone wants their data, or to leave | They use **Download my data** or **Close my account** under **Your data** on their Profile |
| An email reports that "HamComms backup failed" | Tell whoever looks after the server (see [Deployment.md](Deployment.md) §6). Backups are retried; this email means every retry failed |
| The site is down | Uptime alerts go to the Administrators set up in the monitor. Contact whoever looks after the server |
| A page shows "Something went wrong" | Reload. If it keeps happening, note what you were doing; the error is recorded for whoever looks after the server |

Keep this guide with your other procedures, and update it when you change how you work.
