# HamComms — Software Requirements Specification

**Version:** 2.21 (Draft)
**Date:** 2026-12-16
**Source:** Version 1 of this document (RaceOrg, versions 0.1–0.5), extended by the owner's decisions of 2026-12-16 (see CLAUDE.md's decision log)

### Revision History

| Version | Date | Changes |
|---|---|---|
| 0.1 | 2026-12-01 | Initial draft from rough requirements. |
| 0.2 | 2026-12-01 | Answered open questions: added Race Coordinator and Race Organizer roles, invitation-only registration, opt-in contact sharing, after-action reports visible to all operators, optional station gear requirements, and administrator-controlled archiving. |
| 0.3 | 2026-12-01 | Race Coordinators can invite Race Organizers for their races; contact sharing covers email as well as phone; Race Organizers can see their race's Coordinators' contact details. |
| 0.4 | 2026-12-13 | Added FR-1.13: Administrator role preview with live or sample data. |
| 0.5 | 2026-12-14 | FR-2.9: security keys (such as a YubiKey) alongside authenticator apps. FR-7.5: users change their own sign-in email, confirmed by a link sent to the new address. FR-3.7: T-shirt size required for Operators; the password on its own screen, with the email typed again. Version 1 of the application (RaceOrg, tagged `v1.0.0`) implements this version. |
| 2.0 | 2026-12-16 | Renamed HamComms. The system becomes a hub for volunteer communications at events of any kind, run by many Event Administrators and groups. Races become events with event types and locations. New roles: Event Administrator (self-service upgrade, with two-step sign-in and an agreement) and a system-wide Administrator. New sections: groups (FR-17), invitation requests with automatic approval (FR-18), finding events (FR-19), a public landing page (FR-20), and privacy and account data (FR-21). Contact visibility, gear search and after-action report access narrowed for a hub of strangers. |
| 2.1 | 2026-12-16 | Open questions 4–8 answered: group-only events, member invitations, a 14-day wait before new members can vouch or invite, closed accounts' reports kept. Verified clubs approved by an Administrator (FR-17.15–FR-17.21). Data retention and removal by Administrators (FR-15.9–FR-15.16); FR-15.2 changed accordingly. Draft agreement and policy texts in [policies/](policies/). |
| 2.2 | 2026-12-17 | Event visibility (FR-4.18–FR-4.23) replaces FR-17.11's three settings: Public, Group (any group or club the Event Administrator manages, not only the owning group) and Invite only, with event invitations to existing members and to new people (new people limited to 50 a week per event manager). Public events may stay off the public page. References to FR-17.11 now point to FR-4.18. |
| 2.3 | 2026-12-17 | Administrators have every Event Administrator right as well (FR-1.2, FR-1.19, FR-1.20), without upgrading. Places record a county or district and a city or town as well as the first-level division (FR-4.14), and public summaries show the county (FR-20.2). |
| 2.4 | 2026-12-17 | Groups can be invite only (FR-17.5): only invited people join, and the group is hidden from the directory and from everyone outside it. |
| 2.5 | 2026-12-17 | Callsign changes (FR-7.14–FR-7.16): every change is recorded, audited and emailed to the member; earlier callsigns are kept and found; a U.S. licensee's new callsign is checked against the licence data and the result shown to Administrators, without blocking the change. FR-7.2 updated. |
| 2.6 | 2026-12-17 | A home location is optional (FR-7.11, FR-3.7): offered when accepting an invitation and in the profile; without one, distances aren't shown and the member isn't found in the operator search. |
| 2.7 | 2026-12-18 | Assumption 8: version 1's data isn't moved; version 2 starts empty and members are re-invited. From the Phase 21 security review: FR-1.17, a revoked Event Administrator can't upgrade again until an Administrator allows it; NFR-2.5, wrong two-step codes count towards the lockout; FR-11.2, managers assign only people who asked to work the event or members of their own groups. |
| 2.8 | 2026-12-18 | FR-20.6 About page; FR-20.7 PayPal donation link (owner request). |
| 2.9 | 2026-12-18 | FR-18.5: no local copy of the FCC's licence data; the live check (callook.info) is the only source, and when it can't answer the request moves on to vouching or review. |
| 2.10 | 2026-12-18 | FR-16.5–FR-16.7: a Usage page for Administrators, with limits, warnings and optional Cloudflare R2 analytics (owner request). |
| 2.11 | 2026-12-18 | FR-22.1–FR-22.9: the Home page replaces Mine (assignments, invitations received and sent, events managed, requests, groups; system status for Administrators only). NFR-1.7: panels throughout the interface (owner request). |
| 2.12 | 2026-12-19 | UI layout (owner request): FR-1.21 no upgrade offered to members who already have Event Administrator rights; FR-7.17, FR-7.18 the profile's four sections and one sign-in email; FR-19.5, FR-19.6 the Events page's tabs (My Events, Calendar, Event Search); FR-22.10 Home first in the navigation, the phone bar, and Calendar and the managed-events list leaving the navigation. |
| 2.13 | 2026-12-19 | UI updates (owner request): FR-2.10 a show-password button on every password field; FR-4.24 changing an event's status from the status itself; FR-17.22 applying to be a verified club easy to find; FR-22.11 Manage and Administration reached from the profile menu as pages of buttons, each page linking back; the side menu holds the main items and, on larger screens, Manage or Administration (FR-22.10 updated). |
| 2.14 | 2026-12-19 | Section keys (owner request): FR-22.12 Home's keys (Home, My History, Invite People) with the chosen part shown underneath, and Reports no longer linked from Home; FR-17.23 the Groups page's keys (My Groups, Find Groups, New Group); FR-17.16 a club is applied for by creating a group first, then applying to make it a verified club; NFR-1.8 section keys keep two-line labels inside the key, lined up with one-line keys. |
| 2.15 | 2026-12-19 | FR-22.10: the phone's bottom bar is Home, Events, Groups and Reports (Home and Events for Event Organizers); Profile is in the top bar's profile menu. |
| 2.16 | 2026-12-19 | NFR-1.9: on screens narrower than 640 px the signed-in top bar stays on one row with the account menu at the right; the theme choice moves into the account menu; menus opened from the top bar stay on screen (owner request, found on a Pixel 3). |
| 2.17 | 2026-12-19 | Owner request (backlog): FR-7.19 Event Organizers may add an optional callsign; FR-11.8–FR-11.13 helpers who aren't on HamComms, kept by groups and assigned to stations; FR-14.7 their history moved to a new member after a Group Manager confirms; FR-11.2 event managers can assign the event's managers, themselves included, without a request; FR-16.2 Administrators import people from CSV and invite them (now a Should). |
| 2.18 | 2026-12-20 | Maps (owner request, backlog): FR-4.25 every place picker (event location, station location, home location, a search's starting point) lets the place be chosen or confirmed on a map, with the address offered from a chosen point; FR-5.8 an event's stations shown on a map (was a map link); FR-5.12 a station's point picked on a map; NFR-1.10 maps supplement the text, never replace it; NFR-2.10 map tiles served from HamComms's own storage are allowed. |
| 2.19 | 2026-12-20 | FR-11.14: an event manager can assign themselves to a station with one key, unavailable (saying where) while they're assigned elsewhere at the same time, and refused by the server (owner request). |
| 2.20 | 2026-12-20 | FR-10.9: requesting to work from an event's overview; the event's My request page is renamed Request to Work (owner request). |
| 2.21 | 2026-12-21 | FR-11.15: event managers may overstaff a station by assigning past its slots, after confirming; FR-11.2 updated. FR-16.8: the Usage page estimates the month's R2 storage and operations cost from configurable prices (owner requests). |

---

## 1. Introduction

### 1.1 Purpose
HamComms is a secure, web-based hub for the volunteer amateur (ham) radio operators who provide communications at public events: foot races, bicycle rides, parades, triathlons, equestrian endurance rides, public-service events, emergency exercises and similar. Operators use it to find events they can volunteer at and to request to work them. Event Administrators and the groups they belong to use it to organize those events: the stations within each event, operator availability and assignments, the radio equipment operators can bring, schedules, after-action reports and participation history.

### 1.2 Scope
One public deployment (hamcomms.org) serves many Event Administrators and groups, anywhere. The system shall not contain anything specific to one country or region: addresses, phone numbers, licence classes, units and dates shall work anywhere. Where a feature can only be offered in some countries (such as the automatic licence check in FR-18.4), the rest of the system shall work without it.

Anyone may also run their own independent copy of the software (it is licensed under the AGPL). Copies do not share data.

### 1.3 Definitions

| Term | Definition |
|---|---|
| **Member** | Anyone with an account. |
| **Operator** | A licensed amateur radio volunteer who works stations at events. Identified by their callsign. Every member except an Event Organizer is an Operator. |
| **Event Administrator** | An Operator who has upgraded their account (FR-1.14) and can create and run events. |
| **Event Coordinator** | An Operator whom an event's Event Administrator has given management rights over that event. Was "Race Coordinator". |
| **Event Organizer** | A representative of the organization putting on an event (e.g. a race director), not a radio volunteer, who may be given a login to view that event's staffing. Was "Race Organizer". |
| **Administrator** | A member who runs the whole system: accounts, invitation requests, site settings and policies. Not involved in running events unless they are also an Event Administrator. |
| **Group** | A club, emergency communications unit or other team of members (FR-17). Members can belong to several groups. A group can own events. |
| **Group Manager** | A group member who manages the group's details and membership, and administers the group's events. |
| **Event** | A single dated happening that needs radio support. Was "Race". |
| **Event type** | The kind of event (e.g. foot race, bicycle ride, parade, emergency exercise), from a list kept by Administrators. |
| **Event owner** | The Event Administrator who created an event, or the group it belongs to. |
| **Event manager** | Anyone who administers an event: its owning Event Administrator, or a Group Manager of its owning group, or an Event Coordinator of that event. Was "race manager". |
| **Station** | A position within an event that operators staff: an aid station, checkpoint, start/finish, net control, or a mobile unit (e.g. a sag vehicle or a shadow following a participant). |
| **Slot** | One operator position at a station. A station may need several slots. |
| **Shift** | The hours an operator is assigned to a station, within the station's open hours. |
| **Gear** | Radio and support equipment an operator owns and can bring (radios, antennas, power, etc.). |
| **Required gear** | An optional list of gear a station needs, set by an event manager. |
| **Tracking method** | The way participants are tracked at an event, if any (e.g. a specific software package, paper logs, APRS). |
| **After-Action Report (AAR)** | A report submitted after an event about the event or the station worked. |
| **Request** | An operator's expression of interest in working an event, optionally for specific stations. |
| **Assignment** | A confirmed placement of an operator into a slot at a station, for a shift. |
| **Invitation** | A single-use, time-limited link sent by email that lets the recipient create an account. |
| **Invitation request** | A request from someone without an account to be invited (FR-18). |
| **Vouching** | A member confirming that they know someone who has requested an invitation, which approves the request (FR-18.6). |
| **Contact sharing** | An operator's opt-in consent to let certain other members see their mobile phone number and email address (FR-7.8). |
| **Home location** | An operator's approximate location, used only to measure distances to events (FR-7.11). |
| **Region** | The country and first-level division (state, province, county or equivalent) of a place. |
| **Public summary** | The limited, non-specific description of an event shown to visitors who are not signed in (FR-20). |
| **Archive** | A state that removes a record from everyday views while keeping it retrievable. |

### 1.4 Requirement Conventions
- **Shall** means the requirement is mandatory. **Should** means it is desirable but not mandatory.
- Each requirement has a unique ID: `FR-x.y` for functional, `NFR-x.y` for non-functional. IDs from version 1 are kept where the requirement carries over (tests cite them); new areas use FR-17 onwards.
- Priority: **M** = Must have (first release of version 2), **S** = Should have, **C** = Could have (later).

---

## 2. User Roles

| ID | Requirement | Priority |
|---|---|---|
| FR-1.1 | The system shall support the following roles: Operator, Event Coordinator (per event), Event Organizer (per event), Event Administrator, and Administrator; and, within groups, Group Member and Group Manager (FR-17). | M |
| FR-1.2 | Event Administrators and Administrators shall keep every permission an Operator has. Administrators shall also have every Event Administrator right (FR-1.20). | M |
| FR-1.3 | An Administrator shall be able to grant or revoke the Administrator role for any Operator account. | M |
| FR-1.4 | The system shall prevent removal of the last remaining active Administrator account. | M |
| FR-1.5 | An event's Event Administrators shall be able to make any Operator an Event Coordinator for that event, and remove that designation. An event may have more than one Event Coordinator. | M |
| FR-1.6 | An Event Coordinator shall keep all Operator permissions and, for the events they coordinate only, be able to: edit event details, documentation and guidelines; add, edit and remove stations and frequencies; view requests; make, change and remove assignments; print and export schedules; message operators; mark assignments as worked or no-show; and view all after-action reports for the event. | M |
| FR-1.7 | An Event Coordinator shall not be able to create, delete, archive or transfer events, or appoint other Event Coordinators. They shall not be able to send invitations except to Event Organizers for the events they coordinate (FR-3.10), and to Operators as any member can (FR-3.12). | M |
| FR-1.8 | An Event Organizer account shall be linked by an event manager to one or more events. An Event Organizer shall have no operator profile, gear inventory, or ability to request or work events. | M |
| FR-1.9 | An Event Organizer shall be able to view, for their linked events only: event details, documentation, guidelines, stations, and the staffing schedule (including printing it). They shall have read-only access. | M |
| FR-1.10 | Event Organizer logins shall be optional; an event shall be fully usable without any Event Organizer account. | M |
| FR-1.11 | An Event Organizer shall be able to see the full contact information (name, callsign, email, mobile phone) of the event managers of their linked events, regardless of those managers' contact-sharing choices. | M |
| FR-1.12 | When an Operator becomes an event manager (by being appointed Event Coordinator, by creating an event, or by becoming a Group Manager of a group that owns events), the system shall inform them that their contact information will be visible to the event's Event Organizers. | M |
| FR-1.13 | An Administrator shall be able to preview the application as each role (Operator, Event Coordinator of a chosen event, Event Organizer of a chosen event, Event Administrator, and Administrator) using either live data or built-in sample data. A preview shall be read-only, clearly marked on every page, and end at the Administrator's request. No other role shall be able to start a preview. | M |
| FR-1.14 | Any Operator shall be able to upgrade their own account to Event Administrator, without approval, once they have set up two-step sign-in (FR-2.9) and accepted the Event Administrator agreement (which covers handling other members' contact details and conduct towards volunteers). The upgrade shall take effect immediately. | M |
| FR-1.15 | The system shall record which version of the Event Administrator agreement each Event Administrator accepted, and when. When the agreement changes, an Event Administrator shall accept the new version before using Event Administrator rights again. | S |
| FR-1.16 | An Event Administrator or Administrator who no longer has two-step sign-in set up shall keep only Operator rights until they set it up again. | M |
| FR-1.17 | An Event Administrator shall be able to give up the role, and an Administrator shall be able to revoke it, with a reason that is emailed to the member. Events the member owned shall then be transferred (FR-4.16) or become read-only until an Administrator transfers them. A member whose role an Administrator revoked shall not upgrade again until an Administrator allows it. | M |
| FR-1.18 | An Event Administrator shall have, for the events they own and the events of groups they manage, every event permission: creating, editing, cancelling, copying, archiving, unarchiving, deleting and transferring events; stations, required gear and frequencies; documentation and guidelines; appointing Event Coordinators; inviting and linking Event Organizers; requests, staffing and schedules; messaging operators; attendance; and the event's audit trail. They shall have no rights over other events. | M |
| FR-1.19 | An Administrator shall be able to: manage all accounts (deactivate, reactivate, archive, change sign-in email, reset two-step sign-in); grant and revoke roles; review invitation requests (FR-18); manage event types, gear categories, site settings, the Event Administrator agreement, and the privacy policy and terms of use; view the whole audit log; and view any event or group, suspend it, and transfer ownership of events. An Administrator shall not edit another member's event unless they are also one of its event managers. | M |
| FR-1.20 | Administrators shall have every Event Administrator right (FR-1.18) without upgrading or accepting the Event Administrator agreement: they can create events, which they then own, and run the events they own. Losing the Administrator role leaves those rights only if the member is also an Event Administrator; otherwise their events become read-only until transferred (FR-1.17). | M |
| FR-1.21 | A member who already has Event Administrator rights (holding the role, or as an Administrator, FR-1.20) shall not be offered the upgrade; the profile shall say they have those rights instead. | S |

---

## 3. Authentication and Account Management

### 3.1 Login and Sessions

| ID | Requirement | Priority |
|---|---|---|
| FR-2.1 | The system shall require users to log in before accessing any data other than the public pages: the landing page and public event summaries (FR-20), the invitation request form (FR-18), invitation acceptance, password reset, and the privacy policy and terms of use (FR-21). | M |
| FR-2.2 | Users shall log in with their email address and a password. | M |
| FR-2.3 | The system shall not offer open self-registration. Accounts shall be created only by accepting an invitation (Section 3.2), which may come from an approved invitation request (Section 3.3). | M |
| FR-2.4 | An Administrator shall be able to deactivate, reactivate and archive user accounts. A deactivated account shall not be able to log in. | M |
| FR-2.5 | The system shall provide a self-service password reset via a time-limited link sent to the user's registered email address. | M |
| FR-2.6 | Users shall be able to change their own password after confirming their current password. | M |
| FR-2.7 | The system shall end a session after a configurable period of inactivity (default 30 minutes). | M |
| FR-2.8 | Users shall be able to log out explicitly, which ends their session. | M |
| FR-2.9 | The system shall support multi-factor authentication with an authenticator app (TOTP), security keys (e.g. a YubiKey), or both, with one-time recovery codes. It shall be optional for Operators and required for Event Administrators (FR-1.14) and Administrators. | M |
| FR-2.10 | Every password field shall have a **Show password** button that shows the typed password and hides it again, named for screen readers and showing whether the password is visible. The password shall be hidden again when the form is sent. | S |

### 3.2 Invitations

| ID | Requirement | Priority |
|---|---|---|
| FR-3.1 | An Administrator shall be able to invite a new user by entering their email address and choosing the role the account will have (Operator, Event Organizer, or Administrator). | M |
| FR-3.2 | When inviting an Event Organizer, the inviter shall select the event(s) the account will be linked to, from the events they manage. | M |
| FR-3.3 | The system shall send the invitation by email. The email shall contain a unique link that can be used once. | M |
| FR-3.4 | Invitation links shall expire after a configurable period (default 7 days). | M |
| FR-3.5 | The system shall reject an invitation to an email address that already belongs to an account. | M |
| FR-3.6 | An Administrator shall be able to view all invitations with their status (Pending, Accepted, Expired, Revoked), and resend or revoke pending invitations. Every other member shall be able to view, resend and revoke the invitations they sent. Resending shall make the previous link invalid. | M |
| FR-3.7 | On accepting an invitation, the recipient shall set a password, accept the terms of use (FR-21.2), and complete the required profile fields for their role. For Operators, this includes callsign, name, contact information, T-shirt size and the contact-sharing choices (FR-7.8); a home location (FR-7.11) is offered but optional. The password shall be set on its own screen, before the profile, together with the email address typed by the recipient and checked against the invitation, so password managers save the email address as the username. | M |
| FR-3.8 | The account shall become active as soon as the invitation is accepted, with no further approval step. | M |
| FR-3.9 | An Administrator should be able to invite several people at once by entering a list of email addresses with the same role. | S |
| FR-3.10 | An event manager shall be able to invite Event Organizers, linked only to events they manage. | M |
| FR-3.11 | An event manager shall be able to link and unlink existing Event Organizer accounts to and from the events they manage. | S |
| FR-3.12 | Any Operator whose account is at least 14 days old (configurable) should be able to invite another Operator directly by email. Inviting counts as vouching for that person and is recorded on the new account. The number of invitations a member can send shall be limited (configurable; default 10 a week). | S |
| FR-3.13 | A Group Manager should be able to invite someone to join HamComms and their group in one step; accepting makes the new member a member of the group. | S |

### 3.3 Invitation Requests

| ID | Requirement | Priority |
|---|---|---|
| FR-18.1 | Anyone without an account shall be able to request an invitation from a public form, giving their full name, callsign, email address and country, and optionally the callsign of a member who can vouch for them and a short note (e.g. which group they want to join). | M |
| FR-18.2 | The system shall confirm the email address with a link before considering the request. Requests not confirmed within 7 days shall be deleted. | M |
| FR-18.3 | The form's response shall not reveal whether an email address or callsign already has an account or an open request. When one does, the system shall instead email the address with the right next step (e.g. sign in or reset the password). | M |
| FR-18.4 | For a U.S. callsign, the system shall check the request against the FCC's amateur licence data. When the licence is active and the licensee's name matches the name given (family name, and given name or initial, ignoring case, punctuation and accents), the system shall approve the request automatically and send an invitation. | M |
| FR-18.5 | The FCC licence data used by FR-18.4 shall be checked live (through a service that republishes it). If it can't be checked, the request shall go on to vouching or review rather than fail. | M |
| FR-18.6 | When a request names a vouching member, that member shall be emailed and asked to vouch for or decline the request in the application. Any Operator whose account is at least 14 days old (configurable) can vouch for any callsign, from any country; a newer member is told they can't vouch yet, and the request goes on to review. Vouching approves the request and sends an invitation; the voucher is recorded on the new account. | M |
| FR-18.7 | Requests not approved by FR-18.4 or FR-18.6 (no voucher named, the voucher declined or didn't answer within a configurable period, default 7 days) shall go to a review queue, where Administrators approve them (sending an invitation) or decline them. | M |
| FR-18.8 | The requester shall be told the outcome by email. A declined requester may request again after a configurable waiting period (default 30 days). | S |
| FR-18.9 | The system shall record how each account was approved (FCC check, vouched by whom, invited by whom, or by which Administrator). A request's details shall be deleted a configurable period after its decision (default 90 days), apart from that record. | S |
| FR-18.10 | Administrators shall be able to turn automatic approval by the FCC check on and off, and set the voucher's response period and the invitation limits. | S |
| FR-18.11 | The request form shall be protected from automated abuse by rate limits per network address and per email address and by a trap field for bots, without a third-party CAPTCHA service (NFR-2.10). | M |
| FR-18.12 | Licence checks for other countries could be added later, where a reliable public source exists, without changing the rest of the request process. | C |

---

## 4. Event Management

### 4.1 Event Details

| ID | Requirement | Priority |
|---|---|---|
| FR-4.1 | An Event Administrator shall be able to create events, owned by themselves or by a group they manage, and cancel, archive and delete the events they administer. | M |
| FR-4.2 | An event manager shall be able to edit event details. | M |
| FR-4.3 | Each event shall record: name, event type, date(s), time zone, venue and location (an address or place description, and a map point), owner, visibility (FR-4.18), and status (Draft, Planned, Open for Requests, Staffed, Completed, Cancelled). A Draft event shall be visible only to its event managers. | M |
| FR-4.4 | The system shall support events that span more than one day. | M |
| FR-4.5 | Each event shall record contact information for the organization putting it on: name, phone, email, and optional notes. An event may have more than one organizer contact. A contact may optionally be linked to an Event Organizer account. | M |
| FR-4.6 | Each event may record the tracking method used for it. | S |
| FR-4.7 | Each event shall have a general documentation page where event managers can enter formatted text and attach files (e.g. course maps, frequency plans, PDFs). | M |
| FR-4.8 | Each event shall have a general guidelines section (e.g. operating procedures, dress code, check-in instructions) that event managers can edit. | M |
| FR-4.9 | Operators shall be able to view event details, documentation, guidelines and frequencies for every non-archived, non-Draft event whose visibility includes them (FR-4.18). Event Organizers shall see only their linked events. | M |
| FR-4.10 | An Event Administrator shall be able to copy an event they administer (including its stations, required gear, frequencies and documentation) as the starting point for a new event, e.g. the same event in a following year. | S |
| FR-4.11 | Deleting an event that has assignments or after-action reports shall require confirmation. The system shall suggest archiving instead, so that history is kept. | M |
| FR-4.12 | Event managers shall be able to keep a list of any number of radio frequencies for an event, added when the event is created or later. Each entry shall record whether it is simplex or a repeater; for a repeater its offset (shift), tone (CTCSS/PL or DCS) and callsign; its mode; whether it is a primary, secondary or backup frequency (or other); and notes for operators. Everyone who can see the event's details shall be able to see its frequencies. | M |
| FR-4.13 | Administrators shall be able to manage the list of event types. | M |
| FR-4.14 | The system shall work out an event's place from its location: country, first-level division (state, province or nation), county or district (second-level division), and city or town; and let event managers correct them or enter them by hand. Each part may be blank where it doesn't apply. | M |
| FR-4.15 | Event managers should be able to see the event's public summary exactly as visitors will see it (FR-20.2). | S |
| FR-4.16 | An event's Event Administrators shall be able to transfer it to another Event Administrator (who must accept) or to a group they manage. Administrators shall be able to transfer any event. | M |
| FR-4.17 | An Administrator shall be able to suspend an event, hiding it from everyone except its event managers and Administrators, with a reason sent to its Event Administrators, and lift the suspension. | M |
| FR-4.18 | Each event shall have one of three visibility settings, chosen by its event managers when they create or edit it: **Public** (every operator can see it, find it in search and request to work it); **Group** (only members of one chosen group or club can); or **Invite only** (only the operators invited to the event can, FR-4.20). New events shall default to Public. | M |
| FR-4.19 | For Group visibility, an event's Event Administrator shall be able to choose any group or club they manage (FR-17.3), whether or not the group owns the event; a group-owned event may choose its owning group or another group its Group Managers manage. Event Administrators can create a group for this purpose (FR-17.2). | M |
| FR-4.20 | Event managers shall be able to invite operators to an event: existing members, chosen by callsign or email address, who are emailed and see the event (marked Invited) in their event lists; and people without an account, by email address, who receive a HamComms invitation (FR-3) that also invites them to the event. An event invitation can be withdrawn while it is unanswered. Inviting a new person counts as vouching for them, and the 14-day account age of FR-3.12 applies, but event invitations to new people have their own limit (configurable; default 50 a week for each event manager), separate from FR-3.12's. Invitations to existing members aren't limited. | M |
| FR-4.21 | Invited operators shall be able to see and request to work an event whatever its visibility, so invitations also work for Public and Group events (e.g. to add someone outside the group). Event managers shall see the list of invitations with their status (Invited, Requested, Declined, Withdrawn). | M |
| FR-4.22 | Operators who have requested to work an event, or are assigned to it, shall keep seeing it if its visibility later narrows; everyone else shall lose access at once. Event managers, its Event Organizers and Administrators always see it. When a group used for visibility is deleted, its events shall become Invite only, and their managers shall be emailed. | M |
| FR-4.23 | A Public event shall show a public summary on the landing page (FR-20.2) unless its event managers choose to keep it off the public page. Group and Invite only events shall never appear on the public page, in another group's listings, or in search results for people they don't include. | S |
| FR-4.24 | Where an event's status is shown (the event's own header and the event lists), a member who may change it shall be able to choose a new status right there, without opening the event's edit form, under the same rules as editing (FR-4.2; only the event's Event Administrator cancels, FR-4.1). Cancelling shall ask for confirmation. Members who can't change the status shall see it as plain text. | S |
| FR-4.25 | Every place picker (an event's location, a station's location, a member's home location, a search's starting point) shall show the chosen place on a map and let the member choose or move the point on the map instead of, or after, looking it up by name. When a point is chosen on the map, the system shall offer the address or place found for it (a reverse lookup), which the member may use or ignore. A home location chosen on the map is stored approximately like any other (NFR-2.11). | S |

### 4.2 Station Details

| ID | Requirement | Priority |
|---|---|---|
| FR-5.1 | An event manager shall be able to add, edit and remove stations within an event. | M |
| FR-5.2 | Each station shall record: station number, name, and location (text description, with optional latitude/longitude). A mobile station (FR-5.11) needs no fixed location. | M |
| FR-5.3 | Each station shall record an opening time and a closing time (date and time). | M |
| FR-5.4 | The system shall reject a station whose closing time is earlier than its opening time. | M |
| FR-5.5 | Each station shall record the number of operator slots needed. | M |
| FR-5.6 | Each station should allow optional notes, such as access directions and power availability. | S |
| FR-5.7 | Station numbers shall be unique within an event. | M |
| FR-5.8 | The system should show an event's stations that have map points on a map, marked with their numbers, Net Control picked out, alongside the station list; each station in the list keeps its location text (address) and a map link. Mobile stations are listed as having no fixed place. The map is shown to whoever can see the stations. | S |
| FR-5.9 | An event manager shall be able to mark one station in an event as Net Control, the station that coordinates the event's communications. Marking another station moves the designation. | M |
| FR-5.10 | A new station's number shall default to the lowest number not yet used in the event, starting at 00. | M |
| FR-5.11 | A station may be marked as mobile (e.g. a sag vehicle, a sweep, or a shadow following a participant), with a description of its route or area instead of a fixed location. | S |
| FR-5.12 | When editing a station, an event manager should be able to set its map point by choosing it on a map (starting from the event's location or the other stations), and fill the station's location text from the address found for that point (FR-4.25). | S |

### 4.3 Station Required Gear

| ID | Requirement | Priority |
|---|---|---|
| FR-6.1 | An event manager shall be able to give a station an optional list of required gear. A station with no list shall have no gear requirements. | M |
| FR-6.2 | Each required gear entry shall record a gear category (from the categories in FR-8.2), quantity, and optional notes (e.g. "2 m mobile, 50 W minimum"). | M |
| FR-6.3 | Operators shall be able to see a station's required gear when viewing the station and when requesting it. | M |
| FR-6.4 | For each station, the system shall show event managers whether the gear offered by the assigned operators covers the station's required gear, by category and quantity, and highlight any shortfall. | S |
| FR-6.5 | When reviewing requests for a station, the system should indicate which requesting operators offered gear that matches the station's required gear. | S |

---

## 5. Groups

| ID | Requirement | Priority |
|---|---|---|
| FR-17.1 | Each group shall record a name, a type (team, the default, or club, FR-17.15), a short description, its region, and optionally a logo, a website address and a contact email address. | M |
| FR-17.2 | Any Event Administrator shall be able to create a group, becoming its first Group Manager. | M |
| FR-17.3 | Group Managers shall be able to edit the group, manage its members, and appoint or remove other Group Managers. Only Event Administrators can be Group Managers. | M |
| FR-17.4 | A group shall always have at least one Group Manager. The last Group Manager can't leave or be removed until another is appointed; an Administrator can appoint one for a group that has none (e.g. after an account is closed). | M |
| FR-17.5 | Operators and Event Administrators shall be able to join any number of groups. Each group shall choose how people join: anyone can join at once (open); joining needs a Group Manager's approval (the default); or invite only, where only people a Group Manager invites can join (FR-17.6). An invite-only group shall not appear in the group directory or searches, and its page shall not be shown, to anyone who isn't a member, invited, or an Administrator. | M |
| FR-17.6 | Group Managers should be able to invite existing members to join the group. | S |
| FR-17.7 | Members shall be able to leave a group at any time, and Group Managers shall be able to remove members. | M |
| FR-17.8 | Signed-in members shall be able to browse and search groups by name and region, and see each group's description, region and upcoming events visible to them. | M |
| FR-17.9 | A group's members shall be able to see the names and callsigns of the group's other members. Contact details follow FR-7.8. | M |
| FR-17.10 | A group-owned event shall be administered by all the group's Group Managers, as well as its Event Coordinators. An Event Administrator shall be able to transfer their own events to a group they manage (FR-4.16). | M |
| FR-17.11 | An event limited to a group (FR-4.18, FR-4.19) shall be visible to that group's members and listed on the group's page for them. Joining the group gives access to its events; leaving it removes access, except to events the member has requested or is assigned to (FR-4.22). | M |
| FR-17.12 | Group Managers should be able to email all members of the group. | S |
| FR-17.13 | Administrators shall be able to edit, suspend and delete any group. A group that owns events can be deleted only after its events are transferred or archived. | M |
| FR-17.14 | Members should be able to choose to be emailed when a group they belong to opens an event for requests. | S |
| FR-17.15 | A club is a group that represents an established amateur radio club or similar organization (e.g. an emergency communications unit). A group shall be a club only after an Administrator approves it (FR-17.17), and shall then be shown as a verified club on its page and its events. | M |
| FR-17.16 | An Event Administrator shall be able to apply to make a team they manage a verified club, giving: the club's name, website, club callsign (if any), region, and the name, role (e.g. president or secretary) and contact details of the person responsible for representing the club, with an optional note. A club that isn't yet on HamComms is created as a group first (FR-17.2), then applied for. Until approved, the group works as a team. | M |
| FR-17.17 | Administrators shall review club applications. Before approving, an Administrator shall confirm with the club's representative that the club is involved in creating the group, using contact details from an independent public source (e.g. the club's own website or a national association's club listing), not only those given in the application. The system shall record who verified the club, how, when, and any notes. | M |
| FR-17.18 | The system should help with verification by sending a confirmation request to an address the Administrator enters; the representative confirms or denies the club's involvement with a link, and the answer is recorded with the application. | S |
| FR-17.19 | An Administrator shall be able to decline a club application, with a reason emailed to the applicant, and to remove a group's club status later (e.g. when the club withdraws its support), with a reason emailed to its Group Managers. | M |
| FR-17.20 | Club names and club callsigns shall be unique among clubs, and no team shall use the exact name or callsign of a verified club. Changing a club's name or callsign shall need an Administrator's approval. | M |
| FR-17.21 | Administrators shall see a list of pending club applications, and be emailed when one arrives. | M |
| FR-17.22 | A team's Group Managers shall find applying to be a verified club (FR-17.16) at the top of the group's page, with its pending application's state there too; the Groups page shall point Group Managers of teams to it. | S |
| FR-17.23 | The Groups page shall have section keys like the profile's (FR-7.17), each at its own address, with the chosen part shown underneath: **My Groups** (the member's groups), **Find Groups** (the directory and its search, FR-17.8) and **New Group** (creating a group, FR-17.2; only for Event Administrators). It shall open on My Groups, or on Find Groups for a member in no group. | S |

---

## 6. Operator Profile

| ID | Requirement | Priority |
|---|---|---|
| FR-7.1 | Each operator profile shall record: amateur radio callsign, full name, and contact information (email, mobile phone, optional secondary phone, mailing address). | M |
| FR-7.2 | Callsigns shall be unique across the system and stored in upper case. Apart from the automatic approval check (FR-18.4) and the check of a changed callsign (FR-7.16), callsigns shall not be validated against a licence database. A callsign given up is free for another account to use at once; it is not held back, since licensing authorities reissue callsigns. | M |
| FR-7.3 | Each operator profile shall record T-shirt size from a configurable list (e.g. XS, S, M, L, XL, 2XL, 3XL). | M |
| FR-7.4 | Each operator profile should record licence class and emergency contact (name and phone). | S |
| FR-7.5 | Operators shall be able to view and edit their own profile information. Every user shall be able to change their own sign-in email after confirming their password; the change shall take effect only when a one-time link sent to the new address is used, and the current address shall be told of the request. | M |
| FR-7.6 | Administrators shall be able to view and edit any operator's profile. | M |
| FR-7.7 | Event managers shall be able to view the full contact information of operators who have requested or are assigned to an event they manage. | M |
| FR-7.8 | Operators shall choose, separately, whether to share their mobile phone number and email address with (a) the other operators assigned to the same events and those events' Event Organizers, and (b) the other members of their groups. Both choices shall be off unless the operator turns them on, and the screen shall explain who will see the details. | M |
| FR-7.9 | Operators shall be able to change their contact-sharing choices in their profile at any time. The change shall take effect immediately. | M |
| FR-7.10 | Except as allowed by FR-1.11, FR-7.6, FR-7.7, FR-7.8, FR-10.3 and FR-12.2, an operator's contact information shall not be visible to other users. | M |
| FR-7.11 | Each operator may give a home location (a town, or a postal code with its country), used only to measure distances to events. It is optional: without one, distances aren't shown and the operator can't be found in the operator search (FR-8.5). The system shall store it approximately (NFR-2.11) and never show it to other users, except as a region where FR-8.5 allows. | M |
| FR-7.12 | Each member should be able to choose whether distances are shown in miles or kilometres. | S |
| FR-7.13 | Operators shall choose whether Event Administrators can find them in the operator search (FR-8.5). The choice shall be off unless the operator turns it on. | M |
| FR-7.14 | Every change of a member's callsign, by the member or an Administrator, shall be recorded with who made it and when, entered in the audit log, and emailed to the account's address. | M |
| FR-7.15 | A member's earlier callsigns shall be kept and shown with their profile ("formerly …"). The operator search shall find members by an earlier callsign, and a request to join that names a voucher by an earlier callsign shall reach that member, unless another member holds that callsign now. | S |
| FR-7.16 | When a member whose licence class is a U.S. class changes their callsign, the system shall check the new callsign against the U.S. licence data as FR-18.4 does, record the outcome and each lookup in the audit log, and show it to Administrators with the member's callsign history. The check shall never block or undo the change. | S |
| FR-7.17 | The profile shall be divided into four sections, switched like the other section keys: **Details** (contact and operator details, and the Event Administrator role or its upgrade), **Gear**, **Location and search** (home location, distance units, and appearing in the operator search) and **Security and data** (sign-in email, password, two-step sign-in, downloading your data, closing your account, and reporting a member). | S |
| FR-7.18 | The sign-in email shall appear once on a member's own profile, in Security and data, where it is changed (FR-7.5); the Details form shall not repeat it. | S |
| FR-7.19 | Event Organizers, who join by invitation only and need no callsign, may add a callsign if they have one: optionally when accepting their invitation and in their profile, under the same rules as operators' callsigns (FR-7.2, FR-7.14–FR-7.15), without a licence check. | S |

### 6.1 Gear Inventory

| ID | Requirement | Priority |
|---|---|---|
| FR-8.1 | Each operator shall maintain a list of gear they own and could bring to an event. | M |
| FR-8.2 | Each gear item shall record: category (e.g. HF radio, VHF/UHF radio, handheld, antenna, power source, tent/shelter, table/chair, computer, other), optional description/model, quantity, and optional notes. An item without a description is shown by its category name. | M |
| FR-8.3 | Each gear item should record capability attributes where relevant: bands, modes (voice, packet, APRS, digital), and power output. | S |
| FR-8.4 | Operators shall be able to add, edit and remove their own gear items. | M |
| FR-8.5 | Event Administrators should be able to search operators who have opted in (FR-7.13) by gear category and by distance from one of their events. Results shall show name, callsign, region and gear, but not contact details or home location. From the results, an Event Administrator shall be able to invite an operator to request the event; the system sends the message without revealing the operator's address. Administrators shall be able to view every operator's gear. | S |
| FR-8.6 | Administrators shall be able to manage the list of gear categories. | S |

---

## 7. Finding Events

### 7.1 Calendar and Search

| ID | Requirement | Priority |
|---|---|---|
| FR-9.1 | The system shall present a calendar of upcoming and past events visible to the member, viewable by month and as a list. Event Organizers shall see only their linked events. | M |
| FR-9.2 | Each calendar entry shall link to the event details page. | M |
| FR-9.3 | The calendar shall show, for each event, whether the current operator has requested, been assigned to, or not responded to it. | S |
| FR-9.4 | Users should be able to export events (all they can see, or only those they are assigned to) as an iCalendar (.ics) feed or file. | C |
| FR-19.1 | Operators shall be able to search and filter events by: distance from their home location or a place they choose; region (first-level division or county); dates; event type; owning group; gear needed (including "matches my gear"); whether requests are open; and whether stations still need operators. | M |
| FR-19.2 | Search results shall list each event's name, type, dates, region, distance, owner, number of operators still needed, and gear categories needed, sortable by date or distance. | M |
| FR-19.3 | A signed-in operator's starting view should show open events near their home location, with events of their groups first. | S |
| FR-19.4 | Operators could save a search and choose to be emailed when new events match it. | C |
| FR-19.5 | The Events page shall have three tabs, switched with section keys and kept in the page's address: **My Events**, **Calendar** (the calendar, FR-9) and **Event Search** (FR-19.1). It shall open on My Events, or on Event Search for a member with no events of their own. The old addresses of the calendar and of the managed-events list shall open the matching tab. | S |
| FR-19.6 | My Events shall list the member's upcoming events, each with what connects the member to it: events they manage (as Event Administrator, as a Group Manager of the owning group, or as Coordinator), events they are assigned to, events they have asked to work, events they are invited to and haven't answered, and, for Event Organizers, the events they are linked to; past events folded away. Transfer offers waiting for the member (FR-4.16) and the New Event key (for Event Administrators) shall be on this tab. | S |

### 7.2 Public Landing Page

| ID | Requirement | Priority |
|---|---|---|
| FR-20.1 | The system shall have a public landing page, for visitors who are not signed in, that explains what HamComms is and how to join, with links to request an invitation (FR-18) and to sign in. | M |
| FR-20.2 | The landing page shall list upcoming Public events not kept off the public page (FR-4.18, FR-4.23), each as a public summary showing only: event type, region (county or district, first-level division and country), month and year, number of days, number of stations and of operator positions (and how many are still open), the gear categories needed, and whether requests are open. | M |
| FR-20.3 | Public summaries shall never show an event's name, exact dates, venue, addresses, coordinates, station names or locations, frequencies, documentation, contacts, owner, or any member's name or callsign. The server shall send public pages only the fields in FR-20.2. | M |
| FR-20.4 | Visitors should be able to filter the public list by region, event type and gear category. | S |
| FR-20.5 | Each public summary shall invite the visitor to request an invitation to volunteer. | M |
| FR-20.6 | An About page, public and reachable from every page, shall say what HamComms is and who makes it. | S |
| FR-20.7 | Administrators shall be able to set a PayPal donation link; when set, the About page shall offer it so people can help with the site's running costs. Payment happens on PayPal's site; HamComms loads nothing from PayPal and never handles payment details. | C |

### 7.3 Home Page

| ID | Requirement | Priority |
|---|---|---|
| FR-22.1 | A signed-in member's starting page shall be **Home** (at `/home`, named Home in the navigation), replacing "Mine". The old addresses (`/mine`, `/mine/history`, `/mine/assignments/…`) shall redirect to their new places, so bookmarks and links in emails keep working. | M |
| FR-22.2 | Home shall start with what needs the member's answer: event and group invitations sent to them that they haven't answered, and requests to vouch for someone (FR-18.6), each linking to where it is answered. | S |
| FR-22.3 | Home shall show the member's assignments: the next one in full (FR-11.5), later ones listed, and past ones folded away. | M |
| FR-22.4 | For event managers, Home shall show the upcoming events they manage (as Event Administrator, as a Group Manager of the owning group, or as Coordinator), with dates, status and how many operators are still needed (FR-19.2). Event Organizers shall see the events they are linked to. | S |
| FR-22.5 | Home shall show the member's requests to work events, with their status (FR-10.8). | M |
| FR-22.6 | Home shall show the invitations the member sent that are still open: to join HamComms (FR-3.12), to work an event (FR-4.20) and to join a group (FR-17.6), each with who it was sent to (a member by name and callsign, a new person by the address typed), what it is for, and when it was sent or expires, opening the screen where it can be resent or withdrawn. Members' email addresses shall not be shown (FR-8.5). | S |
| FR-22.7 | Home shall show the groups the member belongs to, with each group's kind (team or verified club) and the member's role; Group Managers shall also see how many requests to join are waiting. | S |
| FR-22.8 | Each list on Home should show its five most relevant items (soonest, or newest) with a link to the full list, and every item should open its own details. | S |
| FR-22.9 | The system status (the API and database check) shall be shown on Home only to Administrators. | S |
| FR-22.10 | Home shall be the first item of the main navigation. The main navigation shall be Home, Events, Groups (operators), Reports (operators) and Profile; the phone's bottom bar Home, Events, Groups and Reports (Home and Events for Event Organizers), with Profile in the top bar's profile menu. The calendar and the managed-events list shall no longer be separate navigation items (FR-19.5); the pages for running events and administering the system are reached as in FR-22.11. | S |
| FR-22.11 | The pages for running events (Manage: Invitations, Operators, Archive, Audit log, Help) and for administering the system (Administration) shall be reached from the profile menu in the top bar, as **Manage** and **Administration** entries shown only to members who have those pages, on every screen size. Each shall open a page listing its pages as keys, grouped by purpose, like the profile's section keys, and each of those pages shall link back to it. The side menu shall hold the main items (FR-22.10) and, on larger screens, **Manage** or **Administration** for those who have them; the Profile page shall no longer list these pages. | S |
| FR-22.12 | Home shall have section keys like the profile's (FR-7.17), each at its own address, with the chosen part shown underneath: **Home** (the panels of FR-22.2–FR-22.9), **My History** (FR-14) and **Invite People** (FR-3.12), the last two for operators. After-action reports are reached from the main navigation, not from Home. | S |

---

## 8. Requests to Work

| ID | Requirement | Priority |
|---|---|---|
| FR-10.1 | An operator shall be able to set their availability for an event (Available, Not Available, Maybe), creating a request to work that event. | M |
| FR-10.2 | When requesting to work an event, an operator shall be able to request one or more specific stations, in order of preference, and/or say they will work any station (after their preferences, or anywhere if they list none). Each station's open hours shall be shown while choosing. | M |
| FR-10.3 | Operators assigned to an event shall be able to see the names and callsigns of the other operators assigned to the same event, and the mobile phone numbers and email addresses of those who share them with their event teams (FR-7.8). | M |
| FR-10.4 | When requesting to work an event, an operator shall be able to select which items from their gear inventory they can bring. | M |
| FR-10.5 | An operator shall be able to state partial availability for an event (e.g. available only from a given time to a given time). | S |
| FR-10.6 | An operator shall be able to change or withdraw their request until the event starts. | M |
| FR-10.7 | Operators shall be able to submit requests only for events whose status is Open for Requests and whose visibility includes them (FR-4.18, FR-4.21). | M |
| FR-10.8 | An operator shall be able to view all of their own current and past requests and their status (Pending, Assigned, Not Assigned, Withdrawn). | M |
| FR-10.9 | An operator shall be able to request to work an event from the event's overview, as well as from its Request to Work page: a Request to Work key there opens the same request form in place, and once sent the overview shows the request with the same choices to change or withdraw it. | S |

---

## 9. Staffing and Assignment

| ID | Requirement | Priority |
|---|---|---|
| FR-11.1 | An event manager shall be able to view, for the event, all requests including requested stations, availability windows, and the gear each operator offered. | M |
| FR-11.2 | An event manager shall be able to assign an operator to a slot at a station, for all of the station's open hours or for part of them (a shift), and to change the hours of, remove or move an assignment. They may assign operators who asked to work the event (an invited member accepts by asking), the event's own managers (its Event Administrator and Event Coordinators, themselves included), active members of the groups the manager manages or belongs to even without a request, and helpers who aren't on HamComms (FR-11.8); anyone else must be invited to the event first (FR-4.20). Shifts may share a slot as long as no more operators than the station's slots are on duty at any moment, unless the manager chooses to overstaff the station (FR-11.15). | M |
| FR-11.3 | The system shall show, for each station, whether its slots are filled for all of its open hours, highlight stations that are understaffed, and list the times each station still needs operators and how many. | M |
| FR-11.4 | The system shall warn the event manager when assigning an operator to overlapping shifts (in any event) or to a time outside the operator's stated availability. When filling a time, the system shall offer each operator's hours cut to their stated availability. | S |
| FR-11.5 | The system shall show each operator their assignments, including station, location, opening/closing times, required gear, and links to the event documentation. | M |
| FR-11.6 | The system should notify operators by email when they are assigned, unassigned, or moved, and when event or station details change for an event they are assigned to. | S |
| FR-11.7 | An event manager should be able to send an email message to all operators assigned to an event, or all operators who requested it. | S |
| FR-11.8 | Group Managers of a group, and Administrators, shall be able to keep a list of **helpers who aren't on HamComms** for the group: people who staff stations without an account, hams and non-hams alike (setting up, cleaning up, support, or operating). Each helper has a name, and optionally a callsign, a mobile phone, notes, and the gear they bring (category, description and quantity, as in FR-8.2). The form shall say to add contact details only with the person's permission. A helper's callsign can't be one a member holds. | S |
| FR-11.9 | A group's helpers shall be visible only to its members, Administrators, and the managers of events they are assigned to, and shall always be marked **not on HamComms**. | S |
| FR-11.10 | An event manager who manages or belongs to a helper's group shall be able to assign the helper to a station's shift like an operator (FR-11.2). A helper fills a slot and counts toward coverage (FR-11.3), and the gear they bring counts toward the station's gear coverage (FR-6.4). Overlap warnings (FR-11.4) apply to a helper's own assignments. | S |
| FR-11.11 | Everyone who can see an event's schedule or team (FR-12.5) shall see an assigned helper's name and callsign, marked not on HamComms; a helper's phone, notes and gear shall be shown only to the event's managers and the helper's group's members. Helpers receive no email. | S |
| FR-11.12 | A helper's assignments count as worked or no-show like an operator's (FR-14.4); helpers have their own history, seen by their group's members and Administrators. | S |
| FR-11.13 | Removing a helper from a group shall keep their past assignments as history under their name, marked not on HamComms; their contact details and notes are deleted. Helpers are covered by the retention policy like events (FR-15). | S |
| FR-11.14 | In a station's staffing panel, an event manager who can be assigned to the event (FR-11.2) should be able to assign themselves with an **Assign myself** key, without searching for themselves, for the hours being filled (cut to their availability if they asked to work). The key shall be unavailable, with a note naming the station and hours, while they are assigned elsewhere at an overlapping time, and the server shall refuse a manager's assignment or move of themselves into an overlapping time even when warnings are confirmed; other warnings (FR-11.4) are confirmed as for anyone. | S |
| FR-11.15 | An event manager shall be able to overstaff a station: assigning or moving an operator or helper (or themselves, FR-11.14) into hours when the station already has as many people on duty as its slots shall warn that the station is full then (naming the hours and how many are on duty) and assign only after the manager confirms, like the other assignment warnings (FR-11.4). There is no limit on how many extra people may be assigned, and no station setting: overstaffing happens only by assigning. An overstaffed station is shown as fully staffed, with everyone on duty listed and counted toward gear coverage (FR-6.4); it never shows as needing operators (FR-11.3, FR-20.2). A station's slots can't be lowered below the number of people on duty at once (remove or move people first), but other changes to an overstaffed station are saved as usual. | S |

---

## 10. Schedules and Printing

| ID | Requirement | Priority |
|---|---|---|
| FR-12.1 | The system shall produce a printable event schedule listing every station (number, name, location, opening and closing times) and the operators assigned to it (name and callsign). | M |
| FR-12.2 | When the schedule is viewed by an event manager, it shall include every assigned operator's mobile phone number and email address. When viewed by an Operator or Event Organizer, it shall include them only for operators who share them with their event teams (FR-7.8). | M |
| FR-12.3 | The printable schedule shall include the event's organizer contacts, its event managers' contact information, and the tracking method, if any. | M |
| FR-12.4 | The printable schedule shall be formatted for standard paper (Letter and A4) without navigation elements, using a print-specific layout. | M |
| FR-12.5 | The schedule shall be viewable and printable by event managers, operators assigned to the event, and the event's Event Organizers. | M |
| FR-12.6 | The system should allow exporting the schedule as PDF and as CSV. | S |
| FR-12.7 | The system should allow printing a gear summary for an event (gear committed per station, compared with required gear where set). | C |

---

## 11. After-Action Reports

| ID | Requirement | Priority |
|---|---|---|
| FR-13.1 | An operator assigned to an event shall be able to submit an after-action report for that event and the station they worked. | M |
| FR-13.2 | An after-action report shall include: event, station, author, free-text sections for what went well, issues encountered, and recommendations, plus optional attachments (e.g. photos, logs). | M |
| FR-13.3 | Operators shall be able to submit after-action reports only on or after the event date. | M |
| FR-13.4 | An author shall be able to edit their own report for a configurable period after submission (default 14 days). | S |
| FR-13.5 | An event's after-action reports shall be readable by its event managers, the operators who were assigned to it, and the members of its owning group. Its Event Administrators shall be able to share the event's reports with all members. | M |
| FR-13.6 | The system shall let users browse and filter the after-action reports they can read by event, event type, station, author and date, and search their text. | M |
| FR-13.7 | An event manager should be able to submit an overall event-level after-action report not tied to a single station. | S |
| FR-13.8 | When viewing a station of a recurring event (one copied from an earlier event, FR-4.10), users should be able to see after-action reports they can read from earlier years of the same station. | C |
| FR-13.9 | Event Organizers shall not have access to after-action reports. | M |

---

## 12. Participation History

| ID | Requirement | Priority |
|---|---|---|
| FR-14.1 | The system shall keep a record of every event and station each operator has worked, created from completed assignments. | M |
| FR-14.2 | Operators shall be able to view their own history of prior events and stations worked, including dates. History shall include archived events. | M |
| FR-14.3 | Administrators shall be able to view any operator's participation history. Event managers should be able to view the history of operators who have requested their events. | M |
| FR-14.4 | An event manager shall be able to mark an assignment as worked or no-show after the event. Administrators shall be able to add history entries for past events (e.g. to load historical records). | M |
| FR-14.5 | The system should provide summary reports, such as events worked per operator per year and volunteer counts per event, for Event Administrators (their events and groups) and Administrators (everything). | C |
| FR-14.6 | Operators should be able to add their own entries for events worked outside HamComms. These shall be shown as self-reported. | S |
| FR-14.7 | When someone joins HamComms with the same callsign as a helper (FR-11.8), the helper's group's managers shall be asked to confirm that it is the same person; once confirmed, the helper's assignments from the last 60 days become the new member's history (and their future assignments become the member's), and the helper record is removed. Declining leaves both as they are. Members aren't told of a match until it is confirmed. | S |

---

## 13. Archiving

| ID | Requirement | Priority |
|---|---|---|
| FR-15.1 | Event Administrators shall be able to archive and unarchive the events they administer, and the after-action reports in them. Administrators shall be able to archive and unarchive any event, user account or after-action report. | M |
| FR-15.2 | The system shall never archive or remove events, accounts or reports automatically. Archiving and removal shall be started by an Administrator (or, for archiving their own events, an Event Administrator), using the tools in FR-15.9–FR-15.16. Only short-lived records shall expire on their own: unconfirmed and decided invitation requests (FR-18.2, FR-18.9), ended sessions, and used or expired tokens. | M |
| FR-15.3 | Archiving an event shall also archive its stations, requests, assignments and after-action reports. Unarchiving the event shall restore them. | M |
| FR-15.4 | Archived records shall be hidden from everyday views (calendar, event lists, search, operator lists, report lists) but shall remain viewable in an archive view with search and filtering: by Event Administrators for their own events, and by Administrators for everything. | M |
| FR-15.5 | Archiving a user account shall prevent login and remove the user from operator lists and searches, while keeping their participation history and authored reports. | M |
| FR-15.6 | Archived events shall be read-only until unarchived. | M |
| FR-15.7 | Event Administrators and Administrators should be able to select several records at once to archive, e.g. all events completed before a chosen date. | S |
| FR-15.8 | Archive and unarchive actions shall require confirmation and be recorded in the audit log (FR-16.3). | M |

### 13.1 Data Retention and Removal

| ID | Requirement | Priority |
|---|---|---|
| FR-15.9 | The system shall follow a data retention policy, published in the privacy policy (FR-21.1), with periods kept as site settings. Defaults: completed or cancelled events become due for archiving 12 months after they end, and due for removal 5 years after they end; accounts not signed in to for 3 years become due for closing; audit log entries are kept for 3 years. | M |
| FR-15.10 | Administrators shall have a retention view listing the events, accounts and reports that are due for archiving, removal or closing under the policy, with filters, and should be emailed a monthly summary when anything is due. | M |
| FR-15.11 | From the retention view, Administrators shall be able to archive due events in bulk, and remove archived events that are due for removal, in bulk, after confirmation. | M |
| FR-15.12 | Removing an event shall permanently delete the event and everything belonging to it: stations, required gear, frequencies, documentation and its files, requests, assignments, after-action reports and their attachments, and stored files in file storage. Before deleting, the system shall turn each worked assignment into a participation history entry (event name, type, date, region and station), so operators keep their history. | M |
| FR-15.13 | At least 30 days (configurable) before removal, the system should email the event's Event Administrators that it is due for removal, so they can export its data (FR-16.1). | S |
| FR-15.14 | Administrators shall be able to exempt an event from removal (e.g. a notable event kept for reference), with a reason; exempt events stay archived and are left out of the removal list until the exemption is lifted. | S |
| FR-15.15 | From the retention view, Administrators shall be able to close accounts due for closing (as FR-21.4), after the system has emailed each member at least 30 days before and the member hasn't signed in since. | S |
| FR-15.16 | Removals and closings shall be recorded in the audit log with counts and the event or account names, but no other content. The privacy policy shall say that removed data stays in backups until they expire (TR-11.9). | M |

---

## 14. Data Administration

| ID | Requirement | Priority |
|---|---|---|
| FR-16.1 | Event Administrators should be able to export the operator, event and assignment data of the events they administer to CSV, including archived events. Administrators should be able to export all data. | S |
| FR-16.2 | Administrators should be able to import people from a CSV file (name, email, optional callsign). A preview shall list who will be invited and who is skipped (already a member, already invited, or a row with a problem), and sending creates Operator invitations, optionally joining each person to a chosen group when they accept (FR-3.13). The import is audited. | S |
| FR-16.3 | The system shall keep an audit log of create, update, delete, archive, unarchive, remove, transfer and suspend actions on events, stations, assignments, groups and their memberships, club applications and decisions, invitations, invitation requests, user accounts, roles and settings, and of agreement acceptances, recording the user and time. Entries older than the retention period (FR-15.9) shall be removed by a maintenance command run by whoever operates the server, since the application can't delete audit entries (TR-4.10). | M |
| FR-16.4 | Event Administrators shall be able to view the audit log entries for the events and groups they administer. Administrators shall be able to view the whole audit log. | M |
| FR-16.5 | Administrators should have a Usage page showing how much of the hosting plans HamComms uses: database size, stored uploads, stored backups, emails sent this month, and the numbers of members, events and groups, each against its limit where there is one. | S |
| FR-16.6 | Each limit should be an organization setting, with defaults matching the planned services. The Usage page should warn when a figure passes the warning level (80% of its limit unless changed); Administrators should be emailed once when a figure first passes it in a month, and the monthly summary (FR-15.10) should include the usage. | S |
| FR-16.7 | When a read-only Cloudflare analytics token is configured, the Usage page could also show the month's R2 storage and operations as Cloudflare counts them. HamComms shall not hold any credential that can change its hosting (NFR-2.4). | C |
| FR-16.8 | The Usage page should estimate the month's cost of the object storage (Cloudflare R2): storage (the GB stored beyond the free allowance, at the price per GB-month) and operations (Class A and Class B operations beyond their free allowances, at the price per million), each line and the total in US dollars, never below $0. The prices and free allowances shall be configuration settings, defaulting to Cloudflare's current R2 Standard prices ($0.0185 per GB-month with 10 GB free; Class A $4.50 and Class B $0.36 per million, with 1 million and 10 million free). Storage comes from Cloudflare's figures when available (FR-16.7), otherwise from what the app measures itself (uploads, backups and the map file), labelled as an estimate; operations only from Cloudflare's figures, otherwise shown as not measured. The page shall say the figures are estimates and that the bill is Cloudflare's. | S |

---

## 15. Privacy and Account Data

| ID | Requirement | Priority |
|---|---|---|
| FR-21.1 | The system shall have a privacy policy (including the data retention policy, FR-15.9) and terms of use, kept by Administrators and readable by anyone, including visitors who are not signed in. Drafts are in [policies/](policies/). | M |
| FR-21.2 | Members shall accept the terms of use when accepting an invitation. The system shall record which version they accepted and when, and ask members to accept a changed version at their next sign-in. | M |
| FR-21.3 | Members should be able to download their own data (profile, gear, group memberships, requests, assignments, history and reports) as a file. | S |
| FR-21.4 | Members should be able to close their own account. Closing removes their profile, contact details, home location and gear; their participation history and authored reports are kept under "Former member" without their name or callsign. | S |
| FR-21.5 | Members should be able to report an event, group or member to the Administrators (e.g. for misuse of contact details), with a short explanation. | S |

---

## 16. Non-Functional Requirements

### 16.1 Platform and Accessibility

| ID | Requirement | Priority |
|---|---|---|
| NFR-1.1 | The system shall be a web application usable from current versions of major browsers (Chrome, Firefox, Safari, Edge) on any desktop operating system (Windows, macOS, Linux). | M |
| NFR-1.2 | The user interface shall be responsive and fully usable on mobile phones and tablets (iOS and Android) at screen widths down to 360 px. | M |
| NFR-1.3 | The user interface shall conform to WCAG 2.2 Level AA accessibility guidelines, including keyboard navigation, screen reader support, sufficient color contrast, and text resizing up to 200% without loss of function. | M |
| NFR-1.4 | The system shall not require installing any client software or browser plug-ins. | M |
| NFR-1.5 | Time-based information shall display in the event's local time zone. | M |
| NFR-1.6 | Addresses, phone numbers, distances and dates shall work for any country (Section 1.2). | M |
| NFR-1.7 | Related information shall be grouped in panels throughout the interface (Style Guide §6.11): each section of a page, and each item in a list of separate things (assignments, requests, events, invitations, groups), sits in its own panel, so it is clear what belongs together. | S |
| NFR-1.8 | Section keys (Style Guide §6.2) shall fit labels that wrap onto two lines inside the key, and every key in a row shall be the same height with its indicator and label lined up with the others. | S |
| NFR-1.9 | On screens narrower than 640 px, the signed-in top bar shall stay on one row, with the account menu (the callsign button) at its right end: Help and About shown as icons with their names kept for screen readers, and the Dark / Light / Auto choice moved into the account menu. Menus opened from the top bar shall stay within the screen at every width down to 360 px (NFR-1.2). Signed-out pages, which have no account menu, keep the theme buttons in the top bar. | S |
| NFR-1.10 | Maps shall supplement text, never replace it: every place can be entered and read without the map (text lookup, latitude and longitude fields, the station list), the map can be moved and zoomed with the keyboard, and a point can be chosen without a pointer (a "use the map's centre" control with a centre mark). | M |

### 16.2 Security and Privacy

| ID | Requirement | Priority |
|---|---|---|
| NFR-2.1 | All traffic shall use HTTPS (TLS 1.2 or later). | M |
| NFR-2.2 | Passwords shall be stored only as salted hashes using a modern algorithm (e.g. Argon2id or bcrypt). | M |
| NFR-2.3 | The system shall enforce role-based access control on the server for every request, including the event-level scope of Event Administrators, Event Coordinators and Event Organizers, group membership, and event visibility. Hiding elements in the user interface shall not be relied on for security. | M |
| NFR-2.4 | The system shall protect against the OWASP Top 10 web application risks (e.g. injection, cross-site scripting, cross-site request forgery). | M |
| NFR-2.5 | The system shall rate-limit login attempts and temporarily lock an account after repeated failed attempts, counting wrong two-step codes as well as wrong passwords. | M |
| NFR-2.6 | Personal contact information shall be visible only as permitted by FR-1.11, FR-7.6, FR-7.7, FR-7.8, FR-10.3 and FR-12.2, honoring each operator's contact-sharing choices. | M |
| NFR-2.7 | Uploaded files shall be checked against allowed types and a maximum size (configurable, default 20 MB). | M |
| NFR-2.8 | Invitation, invitation-request, password-reset and email-change tokens shall be generated randomly with at least 128 bits of entropy, and only a hash of each token shall be stored. | M |
| NFR-2.9 | Public pages and the invitation request form shall not reveal whether an email address or callsign belongs to a member. | M |
| NFR-2.10 | Browsers shall load nothing from third parties: services such as geocoding and licence checks shall be called from the server, and no third-party CAPTCHA, analytics, fonts or map tiles shall be used. Map tiles, map fonts and map symbols served from HamComms's own storage under its own domain (for example a storage bucket at a subdomain of the deployment's domain) are not third-party. | M |
| NFR-2.11 | Members' home locations shall be stored at reduced precision (no finer than about 1 km) and used only for distance calculations. | M |

### 16.3 Performance, Reliability and Maintenance

| ID | Requirement | Priority |
|---|---|---|
| NFR-3.1 | Pages shall load within 3 seconds on a typical 4G mobile connection under normal load. | S |
| NFR-3.2 | The system shall support at least 5,000 registered members, 1,000 upcoming events and 250 concurrent users without degradation; event searches shall return within 1 second. | S |
| NFR-3.3 | Data shall be backed up automatically at least daily, and the restore procedure shall be documented. | M |
| NFR-3.4 | The system should be deployable at low cost, on a single small server or a standard cloud hosting service, both for the public deployment and for anyone running their own copy. | S |
| NFR-3.5 | Site settings (site name, logo, T-shirt sizes, gear categories, event types, invitation expiry and limits, approval settings, the wait before new members can vouch, retention periods, the Event Administrator agreement, privacy policy and terms of use) shall be configurable by Administrators without code changes. Email settings shall be configured by whoever runs the server. | M |
| NFR-3.6 | The system shall provide a way to create the first Administrator account on a new installation, since there is no open registration. | M |
| NFR-3.7 | When an outside service (licence data, geocoding, email) is unavailable, the system shall keep working: invitation requests go to vouching or review, and event managers can enter an event's region by hand. | M |

---

## 17. Assumptions

1. One public deployment (hamcomms.org) serves many Event Administrators and groups. Anyone may run an independent copy; copies don't share data with each other.
2. Event managers assign operators to stations; operators request but do not assign themselves.
3. Live event-day tracking of participants is out of scope. The system only records which tracking method an event will use.
4. The system sends email; SMS notifications are out of scope.
5. Event managers can see the full contact details of operators involved in their events regardless of the contact-sharing choices, because they need to reach volunteers. Contact sharing controls visibility to other operators, Event Organizers and group members only.
6. Only U.S. licences are checked automatically at first. Operators elsewhere join through vouching, a member's invitation, or Administrator review.
7. The user interface is in English. Translation is out of scope for version 2.
8. Version 2 doesn't upgrade version 1's database in place, and version 1's data isn't moved: version 2 starts empty and members are re-invited (owner decision, 2026-12-18).

## 18. Open Questions

None at this time. Questions 1–8 of version 2.0 were answered by the owner on 2026-12-16:

1. Public summaries show no event name, group or exact dates; month and year only (FR-20.2, FR-20.3).
2. After-action reports are read by the event's managers, the operators who worked it and its group's members; the Event Administrator can share them with all members (FR-13.5).
3. Only Event Administrators create groups (FR-17.2).
4. Group-only events: yes (FR-17.11). On 2026-12-17 the owner widened this to three visibility settings, Public, Group (any group the Event Administrator manages) and Invite only (FR-4.18–FR-4.23).
5. Any member may invite people directly, limited to 10 a week (FR-3.12).
6. New members can't vouch or invite until their account is 14 days old (FR-3.12, FR-18.6).
7. A closed account's reports are kept under "Former member" (FR-21.4).
8. Claude drafts the Event Administrator agreement, privacy policy and terms of use for the owner's review: [policies/](policies/).
