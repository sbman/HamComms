# HamComms — Administrator Guide

A short guide for the people who run HamComms for the organization. Everything here is under **Administration** in the side menu. On a phone, open the menu first.

## The In-App User Guide

HamComms has a fuller guide built in, for Administrators only. Open it whole from **Administration › Help**, or press **Help** in the top bar to open the section about the page you're on. It opens in a new tab, so you don't lose your place.

## The Roles

| Role | Can |
|---|---|
| **Operator** | Keep a profile and gear list, ask to work events, see their assignments, write after-action reports |
| **Event Coordinator** (per event) | Everything an Operator can, plus run their events: details, stations, frequencies, requests, staffing, schedule, messages. They can also invite Event Organizers for their events |
| **Event Organizer** (per event, read-only) | See their event, its coverage and its team. They don't see requests or after-action reports |
| **Administrator** | Everything, for every event, plus the pages in this guide |

Someone can be a Coordinator of one event and an ordinary Operator in another.

## Getting Started

1. The first Administrator gets an invitation link from whoever set up the server. Open it, choose a password and fill in your profile.
2. On **Profile**, set up **two-step sign-in**: an authenticator app on your phone, a security key such as a YubiKey, or both. Keep the recovery codes somewhere safe.
3. On **Settings**, fill in:
   - the organization's name and logo;
   - the default time zone for new events;
   - T-shirt sizes;
   - how long invitations last;
   - the inactivity sign-out time;
   - how long reports stay editable.
4. Invite a **second Administrator**, so the organization never depends on one person.
5. Optionally, turn on **Administrators must use two-step sign-in**.
   - You can only turn it on once you have set up two-step sign-in yourself.
   - An Administrator who hasn't set it up keeps Operator rights until they do. A banner on every page tells them.

## Everyday Tasks

**Inviting people (Invitations).** Choose the role (Operator, Event Organizer or Administrator), and for an Event Organizer, their events. The person gets an email with a link that works once. To make someone an Event Coordinator, invite them as an Operator, then add them on the event's page.
- If the email didn't arrive, resend it from the invitation list.
- Unused invitations expire after the number of days in Settings.

**Events.** Create an event from **Events**, or copy last year's event (stations, frequencies and documentation come with it). Appoint its Coordinators from the event's page. Coordinators can do the rest.
- Only Administrators can cancel an event, or un-cancel it.
- When an event is over, mark it **Completed**, so it counts in people's participation history.

**People (Users and Operators).**
- **Users:** make someone an Administrator or remove the role, deactivate an account, or reset two-step sign-in for someone who lost their phone or security key and their recovery codes. A reset removes their authenticator app, security keys and recovery codes.
- **Sign-in emails:** people can change their own on **Profile**. The change happens when they use the link sent to the new address, and the old address is told. Changing someone's email on their **Operators** page takes effect at once, with no link.
- **Operators:** everyone's profiles, gear and history. Change someone's sign-in email here.
- HamComms won't let you remove the last active Administrator.

**Gear categories.** The kinds of gear operators can list and stations can require. Radio categories also have bands, modes and power.

**Archive.** Old events, accounts and reports can be archived. Archived things disappear from everyday lists but are kept in full, and can be restored from **Archive**. Nothing is ever archived or deleted automatically.

**Audit log.** A record of every change to events, stations, assignments, invitations, accounts, reports and settings: who made it, when, and what changed. Nobody can edit it.

**Exports.** Operators, events and assignments can be downloaded as CSV files, archived records included.

## Role Preview

**Role preview** shows HamComms as an Operator, Event Coordinator, Event Organizer or another Administrator sees it. Use it to check what people can see, or to help someone who is stuck.

- **Live data:** the real events and people, through your own account with only that role's rights.
- **Sample data:** made-up people and events, so you can try anything without touching real records.

A preview is read-only. A banner on every page shows that you are previewing; choose **End preview** to go back.

## If Something Goes Wrong

| Situation | What to do |
|---|---|
| Someone forgot their password | They use **Forgot your password?** on the sign-in page; the reset link works once |
| Someone lost their authenticator app or security key | If they have another method (an app or a second key) or a recovery code, they sign in with that and remove the lost one on **Profile**. Otherwise, reset their two-step sign-in on **Users** |
| Someone can no longer reach their sign-in email | Change it for them on their **Operators** page; they can't confirm a link sent to an address they can't read |
| Someone is locked out after wrong passwords | The lock lifts by itself after 15 minutes |
| An email reports that "HamComms backup failed" | Tell whoever looks after the server (see [Deployment.md](Deployment.md) §6). Backups are retried; this email means every retry failed |
| The site is down | Uptime alerts go to the Administrators set up in the monitor. Contact whoever looks after the server |
| A page shows "Something went wrong" | Reload. If it keeps happening, note what you were doing; the error is recorded for whoever looks after the server |

Keep this guide with the organization's other procedures, and update it when you change how you work.
