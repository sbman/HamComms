# RaceOrg — Software Requirements Specification

**Version:** 0.5 (Draft)
**Date:** 2026-12-14
**Source:** Original rough requirements notes (retired 2026-12-01; every item is incorporated into this document)

### Revision History

| Version | Date | Changes |
|---|---|---|
| 0.1 | 2026-12-01 | Initial draft from rough requirements. |
| 0.2 | 2026-12-01 | Answered open questions: added Race Coordinator and Race Organizer roles, invitation-only registration, opt-in contact sharing, after-action reports visible to all operators, optional station gear requirements, and administrator-controlled archiving. |
| 0.3 | 2026-12-01 | Race Coordinators can invite Race Organizers for their races; contact sharing covers email as well as phone; Race Organizers can see their race's Coordinators' contact details. |
| 0.4 | 2026-12-13 | Added FR-1.13: Administrator role preview with live or sample data. |
| 0.5 | 2026-12-14 | FR-2.9: security keys (such as a YubiKey) alongside authenticator apps. FR-7.5: users change their own sign-in email, confirmed by a link sent to the new address. FR-3.7: T-shirt size required for Operators; the password on its own screen, with the email typed again. |

---

## 1. Introduction

### 1.1 Purpose
RaceOrg is a secure, web-based platform for coordinating the volunteer amateur (ham) radio operators who provide communications support at ultra-marathons and similar endurance events. It tracks races, the aid/checkpoint stations within each race, operator availability and assignments, the radio equipment operators can bring, and post-race reporting.

### 1.2 Scope
The system is first used for races within a single county, but shall not contain anything specific to that region. Any group organizing radio volunteers for any race, anywhere, shall be able to use it.

### 1.3 Definitions

| Term | Definition |
|---|---|
| **Operator** | A licensed amateur radio volunteer who works stations at races. Identified by their callsign. |
| **Race Coordinator** | An Operator whom an Administrator has given management rights over one or more specific races. |
| **Race Organizer** | A representative of the organization putting on a race (not a radio volunteer) who may optionally be given a login to view that race's staffing. |
| **Administrator** | A user who manages users, invitations, races, stations and assignments, and has full access to all records. |
| **Race** | A single dated event (e.g. an ultra-marathon) that needs radio support. |
| **Station** | A numbered location within a race (aid station, checkpoint, start/finish, net control) that operators staff. |
| **Slot** | One operator position at a station. A station may need several slots. |
| **Gear** | Radio and support equipment an operator owns and can bring (radios, antennas, power, etc.). |
| **Required gear** | An optional list of gear a station needs, set by an Administrator or Race Coordinator. |
| **Tracking system** | The runner/participant tracking method used at a race (e.g. a specific software package, paper logs, APRS). |
| **After-Action Report (AAR)** | A post-race report submitted about the race and the station worked. |
| **Request** | An operator's expression of interest in working a race, optionally for a specific station. |
| **Assignment** | A confirmed placement of an operator into a slot at a station. |
| **Invitation** | A single-use, time-limited link sent by email that lets the recipient create an account with a preset role. |
| **Contact sharing** | An operator's opt-in consent to let other operators assigned to the same race, and that race's Race Organizers, see their mobile phone number and email address. |
| **Archive** | A state applied by an Administrator that removes a record from everyday views while keeping it retrievable. |

### 1.4 Requirement Conventions
- **Shall** means the requirement is mandatory. **Should** means it is desirable but not mandatory.
- Each requirement has a unique ID: `FR-x.y` for functional, `NFR-x.y` for non-functional.
- Priority: **M** = Must have (first release), **S** = Should have, **C** = Could have (later).
- "Race manager" in this document means an Administrator, or a Race Coordinator acting on a race they coordinate.

---

## 2. User Roles

| ID | Requirement | Priority |
|---|---|---|
| FR-1.1 | The system shall support the following roles: Operator, Race Coordinator, Race Organizer, and Administrator. | M |
| FR-1.2 | An Administrator shall have every permission an Operator has, plus the administrative permissions defined in this document. | M |
| FR-1.3 | An Administrator shall be able to grant or revoke the Administrator role for any Operator account. | M |
| FR-1.4 | The system shall prevent removal of the last remaining active Administrator account. | M |
| FR-1.5 | An Administrator shall be able to make any Operator a Race Coordinator for one or more specific races, and remove that designation. A race may have more than one Race Coordinator. | M |
| FR-1.6 | A Race Coordinator shall keep all Operator permissions and, for the races they coordinate only, be able to: edit race details, documentation and guidelines; add, edit and remove stations; view requests; make, change and remove assignments; print and export schedules; message operators; mark assignments as worked or no-show; and view all after-action reports for the race. | M |
| FR-1.7 | A Race Coordinator shall not be able to create, delete or archive races, manage user accounts, or change roles. They shall not be able to send invitations except to Race Organizers for the races they coordinate (FR-3.10). | M |
| FR-1.8 | A Race Organizer account shall be linked by an Administrator to one or more races. A Race Organizer shall have no operator profile, gear inventory, or ability to request or work races. | M |
| FR-1.9 | A Race Organizer shall be able to view, for their linked races only: race details, documentation, guidelines, stations, and the staffing schedule (including printing it). They shall have read-only access. | M |
| FR-1.11 | A Race Organizer shall be able to see the full contact information (name, callsign, email, mobile phone) of the Race Coordinators of their linked races, regardless of the Coordinators' contact-sharing choice. | M |
| FR-1.12 | When an Administrator makes an operator a Race Coordinator, the system shall inform that operator that their contact information will be visible to the race's Race Organizers. | M |
| FR-1.10 | Race Organizer logins shall be optional; a race shall be fully usable without any Race Organizer account. | M |
| FR-1.13 | An Administrator shall be able to preview the application as each role (Operator, Race Coordinator of a chosen race, Race Organizer of a chosen race, and Administrator) using either live data or built-in sample data, in production as well as development. A preview shall be read-only, clearly marked on every page, and end at the Administrator's request. No other role shall be able to start a preview. | M |

---

## 3. Authentication and Account Management

### 3.1 Login and Sessions

| ID | Requirement | Priority |
|---|---|---|
| FR-2.1 | The system shall require users to log in before accessing any data other than the login, invitation acceptance and password-reset pages. | M |
| FR-2.2 | Users shall log in with their email address and a password. | M |
| FR-2.3 | The system shall not offer open self-registration. Accounts shall be created only by accepting an invitation (Section 3.2). | M |
| FR-2.4 | An Administrator shall be able to deactivate, reactivate and archive user accounts. A deactivated account shall not be able to log in. | M |
| FR-2.5 | The system shall provide a self-service password reset via a time-limited link sent to the user's registered email address. | M |
| FR-2.6 | Users shall be able to change their own password after confirming their current password. | M |
| FR-2.7 | The system shall end a session after a configurable period of inactivity (default 30 minutes). | M |
| FR-2.8 | Users shall be able to log out explicitly, which ends their session. | M |
| FR-2.9 | The system should support optional multi-factor authentication with an authenticator app (TOTP), security keys (e.g. a YubiKey), or both, with one-time recovery codes. Administrators should be able to require it for Administrator accounts. | S |

### 3.2 Invitations

| ID | Requirement | Priority |
|---|---|---|
| FR-3.1 | An Administrator shall be able to invite a new user by entering their email address and choosing the role the account will have (Operator, Race Organizer, or Administrator). | M |
| FR-3.2 | When inviting a Race Organizer, the Administrator shall select the race(s) the account will be linked to. | M |
| FR-3.3 | The system shall send the invitation by email. The email shall contain a unique link that can be used once. | M |
| FR-3.4 | Invitation links shall expire after a configurable period (default 7 days). | M |
| FR-3.5 | The system shall reject an invitation to an email address that already belongs to an account. | M |
| FR-3.6 | An Administrator shall be able to view all invitations with their status (Pending, Accepted, Expired, Revoked), and resend or revoke pending invitations. Resending shall make the previous link invalid. | M |
| FR-3.10 | A Race Coordinator shall be able to invite Race Organizers, linked only to races the Coordinator coordinates. A Coordinator shall be able to view, resend and revoke only the invitations they sent. | M |
| FR-3.11 | A Race Coordinator shall be able to link and unlink existing Race Organizer accounts to and from the races they coordinate. | S |
| FR-3.7 | On accepting an invitation, the recipient shall set a password and complete the required profile fields for their role. For Operators, this includes callsign, name, contact information, T-shirt size and the contact-sharing choice (FR-7.8). The password shall be set on its own screen, before the profile, together with the email address typed by the recipient and checked against the invitation, so password managers save the email address as the username. | M |
| FR-3.8 | The account shall become active as soon as the invitation is accepted, with no further approval step. | M |
| FR-3.9 | An Administrator should be able to invite several people at once by entering a list of email addresses with the same role. | S |

---

## 4. Race Management

### 4.1 Race Details

| ID | Requirement | Priority |
|---|---|---|
| FR-4.1 | An Administrator shall be able to create, cancel, archive and delete races. | M |
| FR-4.2 | A race manager shall be able to edit race details. | M |
| FR-4.3 | Each race shall record: name, date(s), general location/venue, and status (Planned, Open for Requests, Staffed, Completed, Cancelled). | M |
| FR-4.4 | The system shall support races that span more than one day. | M |
| FR-4.5 | Each race shall record race organizer contact information: name, phone, email, and optional notes. A race may have more than one organizer contact. A contact may optionally be linked to a Race Organizer account. | M |
| FR-4.6 | Each race shall record the tracking system to be used for the race. | M |
| FR-4.7 | Each race shall have a general documentation page where race managers can enter formatted text and attach files (e.g. course maps, frequency plans, PDFs). | M |
| FR-4.8 | Each race shall have a general guidelines section (e.g. operating procedures, dress code, check-in instructions) that race managers can edit. | M |
| FR-4.9 | All Operators shall be able to view race details, documentation and guidelines for all non-archived races. Race Organizers shall see only their linked races. | M |
| FR-4.10 | An Administrator shall be able to copy an existing race (including its stations, required gear and documentation) as the starting point for a new race, e.g. the same event in a following year. | S |
| FR-4.11 | Deleting a race that has assignments or after-action reports shall require confirmation. The system shall suggest archiving instead, so that history is kept. | M |
| FR-4.12 | Race managers shall be able to keep a list of any number of radio frequencies for a race, added when the race is created or later. Each entry shall record whether it is simplex or a repeater; for a repeater its offset (shift), tone (CTCSS/PL or DCS) and callsign; its mode; whether it is a primary, secondary or backup frequency (or other); and notes for operators. Everyone who can see the race shall be able to see its frequencies. | M |

### 4.2 Station Details

| ID | Requirement | Priority |
|---|---|---|
| FR-5.1 | A race manager shall be able to add, edit and remove stations within a race. | M |
| FR-5.2 | Each station shall record: station number, name, and location (text description, with optional latitude/longitude). | M |
| FR-5.3 | Each station shall record an opening time and a closing time (date and time). | M |
| FR-5.4 | The system shall reject a station whose closing time is earlier than its opening time. | M |
| FR-5.5 | Each station shall record the number of operator slots needed. | M |
| FR-5.6 | Each station should allow optional notes, such as access directions and power availability. | S |
| FR-5.7 | Station numbers shall be unique within a race. | M |
| FR-5.8 | The system should show a map link for stations that have coordinates. | C |
| FR-5.9 | A race manager shall be able to mark one station in a race as Net Control, the station that coordinates the race's communications. Marking another station moves the designation. | M |
| FR-5.10 | A new station's number shall default to the lowest number not yet used in the race, starting at 00. | M |

### 4.3 Station Required Gear

| ID | Requirement | Priority |
|---|---|---|
| FR-6.1 | A race manager shall be able to give a station an optional list of required gear. A station with no list shall have no gear requirements. | M |
| FR-6.2 | Each required gear entry shall record a gear category (from the categories in FR-8.2), quantity, and optional notes (e.g. "2 m mobile, 50 W minimum"). | M |
| FR-6.3 | Operators shall be able to see a station's required gear when viewing the station and when requesting it. | M |
| FR-6.4 | For each station, the system shall show race managers whether the gear offered by the assigned operators covers the station's required gear, by category and quantity, and highlight any shortfall. | S |
| FR-6.5 | When reviewing requests for a station, the system should indicate which requesting operators offered gear that matches the station's required gear. | S |

---

## 5. Operator Profile

| ID | Requirement | Priority |
|---|---|---|
| FR-7.1 | Each operator profile shall record: amateur radio callsign, full name, and contact information (email, mobile phone, optional secondary phone, mailing address). | M |
| FR-7.2 | Callsigns shall be unique across the system and stored in upper case. The system shall not validate callsigns against an external license database. | M |
| FR-7.3 | Each operator profile shall record T-shirt size from a configurable list (e.g. XS, S, M, L, XL, 2XL, 3XL). | M |
| FR-7.4 | Each operator profile should record license class and emergency contact (name and phone). | S |
| FR-7.5 | Operators shall be able to view and edit their own profile information. Every user shall be able to change their own sign-in email after confirming their password; the change shall take effect only when a one-time link sent to the new address is used, and the current address shall be told of the request. | M |
| FR-7.6 | Administrators shall be able to view and edit any operator's profile. | M |
| FR-7.7 | Race Coordinators shall be able to view the full contact information of operators who have requested or are assigned to a race they coordinate. | M |
| FR-7.8 | During invitation acceptance, an operator shall choose whether to opt in to contact sharing. The option shall be off unless the operator selects it, and the screen shall explain who will be able to see their mobile phone number and email address. | M |
| FR-7.9 | Operators shall be able to change their contact-sharing choice in their profile at any time. The change shall take effect immediately. | M |
| FR-7.10 | Except as allowed by FR-1.11, FR-7.6, FR-7.7, FR-10.3 and FR-12.2, an operator's contact information shall not be visible to other users. | M |

### 5.1 Gear Inventory

| ID | Requirement | Priority |
|---|---|---|
| FR-8.1 | Each operator shall maintain a list of gear they own and could bring to a race. | M |
| FR-8.2 | Each gear item shall record: category (e.g. HF radio, VHF/UHF radio, handheld, antenna, power source, tent/shelter, table/chair, computer, other), optional description/model, quantity, and optional notes. An item without a description is shown by its category name. | M |
| FR-8.3 | Each gear item should record capability attributes where relevant: bands, modes (voice, packet, APRS, digital), and power output. | S |
| FR-8.4 | Operators shall be able to add, edit and remove their own gear items. | M |
| FR-8.5 | Administrators shall be able to view the gear inventory of all operators, and search or filter operators by gear category. | M |
| FR-8.6 | Administrators shall be able to manage the list of gear categories. | S |

---

## 6. Race Calendar

| ID | Requirement | Priority |
|---|---|---|
| FR-9.1 | The system shall present a calendar of upcoming and past races, viewable by month and as a list. Race Organizers shall see only their linked races. | M |
| FR-9.2 | Each calendar entry shall link to the race details page. | M |
| FR-9.3 | The calendar shall show, for each race, whether the current operator has requested, been assigned to, or not responded to it. | S |
| FR-9.4 | Users should be able to export races (all, or only the races they are assigned to) as an iCalendar (.ics) feed or file. | C |

---

## 7. Requests to Work

| ID | Requirement | Priority |
|---|---|---|
| FR-10.1 | An operator shall be able to set their availability for a race (Available, Not Available, Maybe), creating a request to work that race. | M |
| FR-10.2 | When requesting to work a race, an operator shall be able to request one or more specific stations, in order of preference, and/or say they will work any station (after their preferences, or anywhere if they list none). Each station's open hours shall be shown while choosing. | M |
| FR-10.3 | Operators assigned to a race shall be able to see the names and callsigns of the other operators assigned to the same race, and the mobile phone numbers and email addresses of those who have opted in to contact sharing. | M |
| FR-10.4 | When requesting to work a race, an operator shall be able to select which items from their gear inventory they can bring to that race. | M |
| FR-10.5 | An operator shall be able to state partial availability for a race (e.g. available only from a given time to a given time). | S |
| FR-10.6 | An operator shall be able to change or withdraw their request until the race starts. | M |
| FR-10.7 | Operators shall be able to submit requests only for races whose status is Open for Requests. | M |
| FR-10.8 | An operator shall be able to view all of their own current and past requests and their status (Pending, Assigned, Not Assigned, Withdrawn). | M |

---

## 8. Staffing and Assignment

| ID | Requirement | Priority |
|---|---|---|
| FR-11.1 | A race manager shall be able to view, for the race, all requests including requested stations, availability windows, and the gear each operator offered. | M |
| FR-11.2 | A race manager shall be able to assign an operator to a slot at a station, for all of the station's open hours or for part of them (a shift), and to change the hours of, remove or move an assignment. They may also assign operators who have not submitted a request. Shifts may share a slot as long as no more operators than the station's slots are on duty at any moment. | M |
| FR-11.3 | The system shall show, for each station, whether its slots are filled for all of its open hours, highlight stations that are understaffed, and list the times each station still needs operators and how many. | M |
| FR-11.4 | The system shall warn the race manager when assigning an operator to overlapping shifts or to a time outside the operator's stated availability. When filling a time, the system shall offer each operator's hours cut to their stated availability. | S |
| FR-11.5 | The system shall show each operator their assignments, including station, location, opening/closing times, required gear, and links to the race documentation. | M |
| FR-11.6 | The system should notify operators by email when they are assigned, unassigned, or moved, and when race or station details change for a race they are assigned to. | S |
| FR-11.7 | A race manager should be able to send an email message to all operators assigned to a race, or all operators who requested it. | S |

---

## 9. Schedules and Printing

| ID | Requirement | Priority |
|---|---|---|
| FR-12.1 | The system shall produce a printable race schedule listing every station (number, name, location, opening and closing times) and the operators assigned to it (name and callsign). | M |
| FR-12.2 | When the schedule is viewed by a race manager, it shall include every assigned operator's mobile phone number and email address. When viewed by an Operator or Race Organizer, it shall include mobile phone numbers and email addresses only for operators who have opted in to contact sharing. | M |
| FR-12.3 | The printable schedule shall include race organizer contact information, Race Coordinator contact information, and the tracking system used. | M |
| FR-12.4 | The printable schedule shall be formatted for standard paper (Letter and A4) without navigation elements, using a print-specific layout. | M |
| FR-12.5 | The schedule shall be viewable and printable by race managers, operators assigned to the race, and the race's Race Organizers. | M |
| FR-12.6 | The system should allow exporting the schedule as PDF and as CSV. | S |
| FR-12.7 | The system should allow printing a gear summary for a race (gear committed per station, compared with required gear where set). | C |

---

## 10. After-Action Reports

| ID | Requirement | Priority |
|---|---|---|
| FR-13.1 | An operator assigned to a race shall be able to submit an after-action report for that race and the station they worked. | M |
| FR-13.2 | An after-action report shall include: race, station, author, free-text sections for what went well, issues encountered, and recommendations, plus optional attachments (e.g. photos, logs). | M |
| FR-13.3 | Operators shall be able to submit after-action reports only on or after the race date. | M |
| FR-13.4 | An author shall be able to edit their own report for a configurable period after submission (default 14 days). | S |
| FR-13.5 | All Operators (including Race Coordinators and Administrators) shall be able to read all after-action reports for non-archived races. | M |
| FR-13.6 | The system shall let users browse and filter after-action reports by race, station, author and date. | M |
| FR-13.7 | A race manager should be able to submit an overall race-level after-action report not tied to a single station. | S |
| FR-13.8 | When viewing a station of a recurring race, users should be able to see after-action reports from prior years of the same station. | C |
| FR-13.9 | Race Organizers shall not have access to after-action reports. | M |

---

## 11. Participation History

| ID | Requirement | Priority |
|---|---|---|
| FR-14.1 | The system shall keep a record of every race and station each operator has worked, created from completed assignments. | M |
| FR-14.2 | Operators shall be able to view their own history of prior races and stations worked, including dates. History shall include archived races. | M |
| FR-14.3 | Administrators shall be able to view any operator's participation history. | M |
| FR-14.4 | A race manager shall be able to mark an assignment as worked or no-show after the race. Administrators shall be able to add history entries for past races (e.g. to load historical records). | M |
| FR-14.5 | The system should provide summary reports, such as races worked per operator per year and volunteer counts per race. | C |

---

## 12. Archiving

| ID | Requirement | Priority |
|---|---|---|
| FR-15.1 | Administrators shall be able to archive and unarchive races, user accounts and after-action reports through the user interface. | M |
| FR-15.2 | The system shall never archive or delete data automatically. All archiving shall be started by an Administrator. | M |
| FR-15.3 | Archiving a race shall also archive its stations, requests, assignments and after-action reports. Unarchiving the race shall restore them. | M |
| FR-15.4 | Archived records shall be hidden from everyday views (calendar, race lists, operator lists, report lists) but shall remain viewable by Administrators in a dedicated archive view with search and filtering. | M |
| FR-15.5 | Archiving a user account shall prevent login and remove the user from operator lists and searches, while keeping their participation history and authored reports. | M |
| FR-15.6 | Archived races shall be read-only until unarchived. | M |
| FR-15.7 | Administrators should be able to select several records at once to archive, e.g. all races completed before a chosen date. | S |
| FR-15.8 | Archive and unarchive actions shall require confirmation and be recorded in the audit log (FR-16.3). | M |

---

## 13. Data Administration

| ID | Requirement | Priority |
|---|---|---|
| FR-16.1 | Administrators shall be able to export operator, race and assignment data to CSV, including archived data. | S |
| FR-16.2 | Administrators should be able to import historical operator data from a CSV file. Imported operators shall receive invitations to activate their accounts. | C |
| FR-16.3 | The system shall keep an audit log of create, update, delete, archive and unarchive actions on races, stations, assignments, invitations and user accounts, recording the user and time. | S |

---

## 14. Non-Functional Requirements

### 14.1 Platform and Accessibility

| ID | Requirement | Priority |
|---|---|---|
| NFR-1.1 | The system shall be a web application usable from current versions of major browsers (Chrome, Firefox, Safari, Edge) on any desktop operating system (Windows, macOS, Linux). | M |
| NFR-1.2 | The user interface shall be responsive and fully usable on mobile phones and tablets (iOS and Android) at screen widths down to 360 px. | M |
| NFR-1.3 | The user interface shall conform to WCAG 2.2 Level AA accessibility guidelines, including keyboard navigation, screen reader support, sufficient color contrast, and text resizing up to 200% without loss of function. | M |
| NFR-1.4 | The system shall not require installing any client software or browser plug-ins. | M |
| NFR-1.5 | Time-based information shall display in the race's local time zone. | M |

### 14.2 Security and Privacy

| ID | Requirement | Priority |
|---|---|---|
| NFR-2.1 | All traffic shall use HTTPS (TLS 1.2 or later). | M |
| NFR-2.2 | Passwords shall be stored only as salted hashes using a modern algorithm (e.g. Argon2id or bcrypt). | M |
| NFR-2.3 | The system shall enforce role-based access control on the server for every request, including the race-level scope of Race Coordinators and Race Organizers. Hiding elements in the user interface shall not be relied on for security. | M |
| NFR-2.4 | The system shall protect against the OWASP Top 10 web application risks (e.g. injection, cross-site scripting, cross-site request forgery). | M |
| NFR-2.5 | The system shall rate-limit login attempts and temporarily lock an account after repeated failed attempts. | M |
| NFR-2.6 | Personal contact information shall be visible only as permitted by FR-1.11, FR-7.6, FR-7.7, FR-10.3 and FR-12.2, honoring each operator's contact-sharing choice. | M |
| NFR-2.7 | Uploaded files shall be checked against allowed types and a maximum size (configurable, default 20 MB). | M |
| NFR-2.8 | Invitation and password-reset tokens shall be generated randomly with at least 128 bits of entropy, and only a hash of each token shall be stored. | M |

### 14.3 Performance, Reliability and Maintenance

| ID | Requirement | Priority |
|---|---|---|
| NFR-3.1 | Pages shall load within 3 seconds on a typical 4G mobile connection under normal load. | S |
| NFR-3.2 | The system shall support at least 500 registered users and 50 concurrent users without degradation. | S |
| NFR-3.3 | Data shall be backed up automatically at least daily, and the restore procedure shall be documented. | M |
| NFR-3.4 | The system should be deployable by a volunteer group at low cost, on a single small server or a standard cloud hosting service. | S |
| NFR-3.5 | Organization-specific settings (organization name, logo, T-shirt sizes, gear categories, time zone default, invitation expiry, email settings) shall be configurable without code changes, per Section 1.2. | M |
| NFR-3.6 | The system shall provide a way to create the first Administrator account on a new installation, since there is no open registration. | M |

---

## 15. Assumptions

1. Each deployment serves a single volunteer organization. Running several independent organizations on one instance is out of scope.
2. Race managers assign operators to stations; operators request but do not assign themselves.
3. Live race-day tracking of runners is out of scope. The system only records which tracking system a race will use.
4. The system sends email; SMS notifications are out of scope for the first release.
5. Race Coordinators and Administrators can see the full contact details of operators involved in their races regardless of the contact-sharing choice, because they need to reach volunteers. Contact sharing controls visibility to other operators and Race Organizers only.
6. Administrators can invite any role. Race Coordinators can invite only Race Organizers, for their own races.

## 16. Open Questions

None at this time.
