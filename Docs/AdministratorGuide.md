# HamComms — Administrator Guide

A short guide for the people who run HamComms for the organization. Everything here is under **Administration** in the side menu. On a phone, open the menu first.

## The In-App User Guide

HamComms has a fuller guide built in, for Administrators and Event Administrators. Open it whole from **Administration › Help**, or press **Help** in the top bar to open the section about the page you're on. It opens in a new tab, so you don't lose your place.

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
2. On **Profile**, set up **two-step sign-in**: an authenticator app on your phone, a security key such as a YubiKey, or both. Keep the recovery codes somewhere safe. Administrators must use it: until you do, you have only Operator rights, and a banner on every page reminds you.
3. On **Settings**, fill in:
   - the organization's name and logo;
   - the default time zone for new events;
   - T-shirt sizes;
   - how long invitations last;
   - the inactivity sign-out time;
   - how long reports stay editable.
4. Invite a **second Administrator**, so the organization never depends on one person.
5. Read the **Event Administrator agreement** (Administration › Agreement), which members accept before they run events, and publish a new version if it needs changes.

## Everyday Tasks

**Inviting people (Invitations).** Choose the role (Operator or Administrator; Event Organizers are invited by the managers of their events), and for an Event Organizer, their events. The person gets an email with a link that works once. To make someone an Event Coordinator, invite them as an Operator; the event's Event Administrator then adds them on the event's page. Members become Event Administrators themselves, from their Profile.
- If the email didn't arrive, resend it from the invitation list.
- Unused invitations expire after the number of days in Settings.

**Events.** Events are run by their **Event Administrators**: members who upgraded their accounts (two-step sign-in and the agreement), each running only the events they own. An Event Administrator creates an event from **Events**, or copies last year's (stations, frequencies and documentation come with it), and appoints its Coordinators from the event's page. Coordinators can do the rest.
- Only the event's Event Administrator can cancel an event, or un-cancel it.
- When an event is over, mark it **Completed**, so it counts in people's participation history.
- Administrators can do everything an Event Administrator can, without upgrading: create events and run the ones they own (**Events I manage**). They can open anyone else's event read-only, but don't edit it unless they also manage it. From the event's page they can **suspend** it (hidden from everyone but its managers, with a reason emailed to its Event Administrator) or **transfer** it to another Event Administrator, who must accept. Events whose Event Administrator gave up the role, or had it removed, are read-only until transferred.

**People (Users and Operators).**
- **Users:** make someone an Administrator or remove the role, remove someone's Event Administrator role (with a reason emailed to them), deactivate an account, or reset two-step sign-in for someone who lost their phone or security key and their recovery codes. A reset removes their authenticator app, security keys and recovery codes.
- **Sign-in emails:** people can change their own on **Profile**. The change happens when they use the link sent to the new address, and the old address is told. Changing someone's email on their **Operators** page takes effect at once, with no link.
- **Operators:** everyone's profiles, gear and history. Change someone's sign-in email here.
- HamComms won't let you remove the last active Administrator.

**Gear categories.** The kinds of gear operators can list and stations can require. Radio categories also have bands, modes and power.

**Archive.** Old events, accounts and reports can be archived. Archived things disappear from everyday lists but are kept in full, and can be restored from **Archive**. Event Administrators also archive and unarchive their own events. Nothing is ever archived or deleted automatically.

**Audit log.** A record of every change to events, stations, assignments, invitations, accounts, roles, reports and settings, including event transfers and suspensions and agreement acceptances: who made it, when, and what changed. Nobody can edit it.

**Club applications.** Event Administrators can ask for a group to be shown as a verified club. Before approving, confirm with the club's representative, using contact details from an independent public source such as the club's own website; **Ask the club** emails them a link to confirm or deny. Record how you confirmed it, then approve, or decline with a reason. You can later remove a group's club status, and suspend or delete any group from its page.

**Agreement.** The Event Administrator agreement members accept before they run events. Publishing a new version asks every Event Administrator to accept it before they use their rights again.

**Exports.** Operators, events and assignments can be downloaded as CSV files, archived records included.

## Role Preview

**Role preview** shows HamComms as an Operator, Event Coordinator, Event Organizer, Event Administrator or another Administrator sees it. Use it to check what people can see, or to help someone who is stuck.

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
