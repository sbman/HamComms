# HamComms Privacy Policy

**Draft for review.** Version 0.1, 2026-12-16.

This policy explains what HamComms (hamcomms.org) keeps about you, who can see it, how long it is kept, and your choices. HamComms is run by **[name of the person or organization running HamComms]** ("we"). Contact: **[contact email]**.

The short version: we keep what's needed to organize volunteer communications at events, show your contact details only to the people who need them or whom you choose, never sell or advertise with your data, and don't use tracking or analytics.

## 1. What we keep

**Your account and profile**
- Sign-in email, password (stored only as a one-way hash), two-step sign-in settings.
- Name, callsign, licence class, mobile and other phone numbers, contact email, mailing address, emergency contact, T-shirt size.
- Your home location: a town or postal code you enter, stored only approximately (to about 1 km), used to measure distances to events.
- Your gear, group memberships, and your choices about contact sharing and being found in operator searches.

**What you do in HamComms**
- Requests to work events, assignments and shifts, attendance, participation history.
- After-action reports and files you upload.
- Who invited you or vouched for you, and how your account was approved.
- An audit log of important changes (who changed what, and when), kept for security and accountability.

**When you request an invitation**
- Your name, callsign, email, country, the member you named to vouch for you, and your note.

**Technical information**
- Session records while you are signed in, and network addresses used for rate limiting and security logs.
- A cookie that keeps you signed in, and one that protects forms. There are no advertising or tracking cookies.

## 2. Who can see your information

- **Your name and callsign** are visible to members working the same events as you and members of your groups.
- **Your phone number and email** are visible to:
  - the managers of events you request or are assigned to (they need to reach volunteers);
  - the Event Organizers of events you manage, if you are an event manager;
  - the operators on your event teams and those events' Event Organizers, *only if* you turn on sharing with event teams;
  - members of your groups, *only if* you turn on sharing with groups.
- **Operator search:** if you opt in, Event Administrators can find you by gear and general area. They see your name, callsign, region and gear, never your contact details or home location.
- **Your home location** is never shown to anyone.
- **Administrators** can see all accounts, to run and protect the service.
- **Visitors who aren't signed in** see only general event summaries (type, region, month, positions, gear needed), never names, places, frequencies or people.

## 3. Services we use

We send the minimum needed to these services, from our server; your browser never contacts them.

| Service | What is sent | Why |
|---|---|---|
| callook.info, which republishes the U.S. FCC's public licence data | The callsign in an invitation request | To check a U.S. licence and approve the request automatically |
| OpenStreetMap's Nominatim geocoder | Place names and postal codes you enter | To turn them into a location and region |
| Have I Been Pwned | The first 5 characters of a hash of a new password, never the password | To refuse passwords known from data breaches |
| **[email provider]** | Email addresses and message content | To send invitations, notices and messages |
| **[hosting and storage providers]** | Everything, stored on our behalf | To run HamComms and keep backups |
| **[error tracking service, if used]** | Technical details of errors | To find and fix problems |

> **Owner:** fill in the providers you use (e.g. Render, Cloudflare R2, your SMTP provider), and where they store data.

## 4. How long we keep it

| Data | Kept |
|---|---|
| Events, with their stations, documents, requests, assignments, reports and files | Archived about 12 months after the event ends; removed about 5 years after it ends. Administrators carry out archiving and removal; an event may be kept longer for reference. When an event is removed, your history keeps a short entry (event name, type, date, region, station). |
| Your account | Until you close it. Accounts not signed in to for 3 years may be closed after we email you. |
| Closed accounts | Profile, contact details, home location and gear are deleted. Participation history and reports you wrote are kept under "Former member", without your name or callsign. |
| Invitation requests | Deleted after 7 days if the email isn't confirmed; otherwise 90 days after the decision, apart from a note of how your account was approved. |
| Audit log | 3 years. |
| Sessions and one-time links | Deleted when they end or expire. |
| Backups | Daily backups for 30 days and monthly backups for 12 months. Deleted data disappears from backups as they expire. |

## 5. Your choices and rights

- **See and correct** your information in your profile at any time.
- **Contact sharing and operator search** are off unless you turn them on, and you can change them at any time.
- **Download** your information from your profile.
- **Close** your account from your profile (see section 4 for what's kept).
- **Ask us** about anything else, including a copy of what we hold or a correction you can't make yourself: **[contact email]**.

Depending on where you live, you may have further rights under data-protection law, including complaining to your data-protection authority.

> **Owner:** if members in the EU or UK are expected, this policy needs a GDPR review: the lawful basis for each use (mainly contract and legitimate interests), international transfers to your hosting providers, and a named controller.

## 6. Security

Passwords are hashed with Argon2id, all traffic uses HTTPS, two-step sign-in is available to everyone and required for Event Administrators and Administrators, and access to every record is checked on the server. If a breach affecting your information happens, we will tell you.

## 7. Changes

We'll tell members by email and in HamComms before this policy changes.
