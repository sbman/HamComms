import type { ReactNode } from 'react';

export interface GuideSection {
  id: string;
  title: string;
  content: ReactNode;
}

/**
 * The in-app user guide, written for Event Administrators (who run events)
 * and Administrators (who run HamComms).
 * Each section’s title is rendered by the help page as an h2, so content
 * starts with paragraphs and uses h3 for sub-headings.
 */
export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    content: (
      <>
        <p>
          HamComms helps amateur radio operators provide communications at public events of every
          kind: foot races, bicycle rides, parades, exercises and more. It keeps track of events and
          their stations, operators and their gear, requests to work, who is assigned where and
          when, printable schedules, after-action reports and everyone’s participation history.
        </p>
        <p>
          This guide is for <strong>Event Administrators</strong>, who create and run events, and{' '}
          <strong>Administrators</strong>, who run HamComms itself. Their pages open from the
          profile menu (the button with your callsign in the top bar), on every screen size:{' '}
          <strong>Manage</strong> for Event Administrators and event managers (Invitations,
          Operators, Archive, Audit log and this guide) and <strong>Administration</strong> for
          Administrators. Each opens a page of keys, grouped by purpose, and every page opened from
          it has a <strong>← Manage</strong> or <strong>← Administration</strong> link back at the
          top. On larger screens, the side menu also has <strong>Manage</strong> or{' '}
          <strong>Administration</strong>. Administrators find the shared pages under
          Administration, so they have no Manage entry.
        </p>
        <p>
          The side menu holds <strong>Home</strong>, <strong>Events</strong>,{' '}
          <strong>Groups</strong>, <strong>Reports</strong> and <strong>Profile</strong> (Event
          Organizers have Home, Events and Profile). On a phone, the bar at the bottom has Home,
          Events, Groups and Reports (Event Organizers: Home and Events), and Profile is in the
          profile menu at the top.
        </p>
        <h3>First steps for a new Event Administrator</h3>
        <ol>
          <li>
            On <strong>Profile</strong>, under <strong>Security and data</strong>, set up{' '}
            <strong>Two-step sign-in</strong>. Event Administrators must use it.
          </li>
          <li>
            Under <strong>Event Administrator</strong> on the Profile, read and accept the
            agreement. See <a href="#event-admins">Event Administrators</a>.
          </li>
          <li>
            Create your first event (see <a href="#events">Events and the calendar</a>), add its
            stations, and appoint Event Coordinators to help you run it.
          </li>
        </ol>
        <h3>First steps for a new Administrator</h3>
        <ol>
          <li>
            Open the invitation link you were given, choose a password and fill in your details. See{' '}
            <a href="#invitations">Invitations</a> for what the two screens ask.
          </li>
          <li>
            On <strong>Profile</strong>, set up <strong>Two-step sign-in</strong>: an authenticator
            app on your phone, a security key such as a YubiKey, or both. Administrators must use
            it: until you do, you have only Operator rights. Keep your recovery codes somewhere
            safe. See <a href="#signing-in">Signing in and account security</a>.
          </li>
          <li>
            On <strong>Settings</strong>, enter the organization’s name, upload a logo, and check
            the default time zone for new events, the T-shirt sizes, how long invitations last, the
            inactivity sign-out time, how long reports stay editable and the retention periods. See{' '}
            <a href="#settings">Settings</a>.
          </li>
          <li>
            Publish the reviewed <strong>Terms of use</strong> and <strong>Privacy policy</strong>{' '}
            (see <a href="#agreement">The Event Administrator agreement</a>, which works the same
            way).
          </li>
          <li>
            Invite a <strong>second Administrator</strong>, so the organization never depends on one
            person.
          </li>
          <li>
            Check the <a href="#gear-categories">Gear categories</a>, the{' '}
            <a href="#event-types">Event types</a> and the{' '}
            <a href="#agreement">Event Administrator agreement</a>, then invite your first members.
            After that, people can also ask to join (see{' '}
            <a href="#requests-to-join">Requests to join</a>).
          </li>
        </ol>
        <h3>Using this guide</h3>
        <p>
          The <strong>Help</strong> button in the top bar opens this guide at the section for the
          page you are on. The whole guide is the <strong>User guide</strong> key on the Manage and
          Administration pages. Links inside the guide take you to related sections.
        </p>
      </>
    ),
  },
  {
    id: 'roles',
    title: 'Roles and what they can do',
    content: (
      <>
        <p>HamComms has five roles.</p>
        <ul>
          <li>
            <strong>Operator</strong>: keeps a profile and gear list, asks to work events, sees
            their assignments and event team, and writes and reads after-action reports.
          </li>
          <li>
            <strong>Event Coordinator</strong> (for a particular event): everything an Operator can
            do, plus running that event: its details, stations, frequencies, documentation,
            requests, staffing, attendance and schedule. Coordinators can also invite and link Event
            Organizers for their events. They can’t create, copy, delete, archive, cancel or
            transfer events, or appoint other Coordinators.
          </li>
          <li>
            <strong>Event Organizer</strong> (for particular events, read-only): usually someone
            from the event itself, such as the event director. They see only the events they are
            linked to: the details, stations, frequencies, documentation, coverage, team and
            schedule. They don’t see requests or after-action reports, and they don’t ask to work
            events.
          </li>
          <li>
            <strong>Event Administrator</strong>: an Operator who has upgraded their account (see{' '}
            <a href="#event-admins">Event Administrators</a>). They create events and have every
            right over the events they own: details, stations, Coordinators, Event Organizers,
            staffing, copying, cancelling, archiving, deleting and transferring. They have no rights
            over other people’s events. Event Administrators can also create groups and be their{' '}
            <strong>Group Managers</strong>, running the events a group owns (see{' '}
            <a href="#groups">Groups</a>).
          </li>
          <li>
            <strong>Administrator</strong>: runs HamComms: accounts and roles, requests to join,
            club applications, gear categories, event types, settings, the terms of use, privacy
            policy and Event Administrator agreement, retention, reports from members, the archive
            and the audit log. Administrators can also do everything an Event Administrator can,
            without upgrading: create events and run the ones they own. They can see every event,
            suspend one, or transfer it to another Event Administrator, but they don’t edit someone
            else’s event unless they also manage it.
          </li>
        </ul>
        <p>
          Administrators and Event Administrators need two-step sign-in. The Coordinator role
          belongs to an event, not to a person’s account: an operator can coordinate one event and
          be an ordinary Operator in another. An event’s Event Administrator appoints its
          Coordinators on the event’s Overview (see <a href="#events">Events and the calendar</a>).
          Event Organizers have their own kind of account, created by invitation.
        </p>
        <h3>Who sees contact details</h3>
        <p>
          Each operator chooses whether to share their phone number and email address with their
          event team, with the <strong>Share my phone and email with my event team</strong> switch.
          They choose when they accept their invitation and can change it later on their profile.
        </p>
        <ul>
          <li>Administrators always see everyone’s full contact details.</li>
          <li>
            An event’s managers (its Event Administrator and Coordinators) always see the full
            details of everyone who asked to work, or is assigned to, that event.
          </li>
          <li>Event Organizers always see their event’s managers’ details.</li>
          <li>
            If an operator shares, the other operators assigned to the same event, and that event’s
            Event Organizers, see their phone number and email address.
          </li>
          <li>Otherwise, other people don’t see them.</li>
        </ul>
        <p>
          These rules apply everywhere: the Team page, the schedule, the printout, the PDF and the
          CSV.
        </p>
      </>
    ),
  },
  {
    id: 'signing-in',
    title: 'Signing in and account security',
    content: (
      <>
        <p>
          Everyone signs in with their email address and password. Accounts are by invitation only:
          a member invites someone, or they ask for an invitation from the sign-in page (see{' '}
          <a href="#requests-to-join">Requests to join</a>).
        </p>
        <p>
          Every password field has a <strong>Show</strong> key that shows what you typed, to check
          it; its light is on while the password is visible. The password is hidden again when the
          form is sent.
        </p>
        <h3>Forgotten passwords</h3>
        <p>
          On the sign-in page, <strong>Forgot your password?</strong> asks for an email address and
          sends a reset link. The link works once and expires in one hour. Passwords must be at
          least 12 characters, and HamComms refuses passwords that have appeared in known data
          breaches.
        </p>
        <h3>Lockout and signing out</h3>
        <ul>
          <li>
            After 5 wrong passwords or two-step codes in a row, the account is locked for 15
            minutes. The lock lifts by itself; nobody needs to do anything.
          </li>
          <li>
            HamComms signs people out after a period without activity, set in{' '}
            <a href="#settings">Settings</a> (30 minutes unless you change it).
          </li>
          <li>
            Changing your password signs you out on your other devices, and cancels a sign-in email
            change that hasn’t been confirmed yet.
          </li>
        </ul>
        <h3>Two-step sign-in</h3>
        <p>
          With two-step sign-in, a stolen password isn’t enough to get in. Each person sets it up in
          the <strong>Two-step sign-in</strong> section of their <strong>Profile</strong>:
        </p>
        <ul>
          <li>
            <strong>Authenticator app</strong>: choose <strong>Set up an authenticator app</strong>,
            scan the QR code with the app (or type the key), enter the 6-digit code and choose{' '}
            <strong>Turn on</strong>.
          </li>
          <li>
            <strong>Security keys</strong>: give the key a name (for example “Blue YubiKey”), choose{' '}
            <strong>Add security key</strong> and touch the key. You can add more than one.
          </li>
          <li>
            <strong>Recovery codes</strong>: when two-step sign-in is first turned on, HamComms
            shows 10 recovery codes once. Each signs you in once without your phone or key. Save
            them somewhere safe. <strong>New recovery codes</strong> replaces them.
          </li>
        </ul>
        <p>
          When signing in, after the password HamComms asks for a security key (
          <strong>Use security key</strong>) or a code from the app or a recovery code (
          <strong>Sign in with code</strong>). This second step must be finished within a few
          minutes. Adding or removing a method, or making new recovery codes, needs your password.
        </p>
        <h3>Required for Administrators and Event Administrators</h3>
        <p>
          Administrators and Event Administrators must use two-step sign-in. One without it is not
          locked out: they keep only Operator rights, and a banner on every page tells them to set
          it up. While they hold the role, they can’t remove their last two-step method.
        </p>
        <h3>Resetting someone’s two-step sign-in</h3>
        <p>
          If someone loses their phone or key and has no other method or recovery code, use{' '}
          <strong>Reset two-step</strong> on the <a href="#users">Users</a> page. This removes their
          authenticator app, security keys and recovery codes, signs them out everywhere and emails
          them, so make sure you are really dealing with them. They can set it up again on their
          Profile.
        </p>
      </>
    ),
  },
  {
    id: 'profile',
    title: 'Profile, gear and sign-in email',
    content: (
      <>
        <p>
          Everyone has a <strong>Profile</strong> page in sections, switched with the keys at the
          top: <strong>Details</strong>, <strong>Gear</strong>, <strong>Location and search</strong>{' '}
          and <strong>Security and data</strong>. Event Organizers have Details and Security and
          data.
        </p>
        <h3>Details</h3>
        <ul>
          <li>
            <strong>Contact details</strong>: Full name, Callsign (always shown in capitals), Mobile
            phone, Other phone and Mailing address, and the{' '}
            <strong>Share my phone and email with my event team</strong> switch (see{' '}
            <a href="#roles">Roles and what they can do</a>).
          </li>
          <li>
            <strong>Changing your callsign</strong>: type the new one and save. Your events, history
            and groups move with it, and your earlier callsigns are kept (“Formerly …”). The change
            is emailed to your address and recorded in the audit log, and if your license class is a
            U.S. one, the new callsign is checked against the FCC’s licence data for Administrators
            to see. The old callsign is free for someone else straight away.
          </li>
          <li>
            <strong>Operator details</strong>: T-shirt size (from the sizes in Settings), License
            class (chosen from a list, or “Other (non-U.S.)” to type any other), and an emergency
            contact name and phone.
          </li>
        </ul>
        <p>
          Choose <strong>Save profile</strong> to keep changes. Event Organizers have a shorter
          profile: name, mobile phone and, if they have one, a callsign (optional for them, and also
          offered when they accept their invitation). Details also has the{' '}
          <strong>Event Administrator</strong> card: the upgrade for members who don’t have those
          rights, or a note that you have them (Administrators have them without holding the role,
          so they aren’t offered the upgrade). The sign-in email isn’t shown here; it is under
          Security and data.
        </p>
        <h3>Security and data</h3>
        <p>
          The sign-in email (see below), <strong>Change password</strong>,{' '}
          <strong>Two-step sign-in</strong> and <strong>Your data</strong>.
        </p>
        <h3>Your data</h3>
        <ul>
          <li>
            <strong>Download my data</strong> saves a file with your profile, gear, groups,
            requests, assignments, history and reports.
          </li>
          <li>
            <strong>Report a member</strong> tells the Administrators about someone, by callsign.
          </li>
          <li>
            <strong>Close my account…</strong> asks for your password, then deletes your profile,
            contact details, home location and gear and signs you out everywhere. Events you worked
            and reports you wrote stay under “Former member”. The only Administrator, or a group’s
            only Group Manager, has to hand that on first.
          </li>
        </ul>
        <h3>Location and search</h3>
        <p>Operators only.</p>
        <ul>
          <li>
            <strong>Home location</strong>: look up a town, or a postal code with its country, and
            choose the match; where maps are available, check it on the map (or choose it there
            instead) and choose <strong>Use this place</strong>. It’s used only to measure distances
            to events, stored to about 1 km, and never shown to anyone else.
          </li>
          <li>
            <strong>Show distances in</strong> miles or kilometres (automatic follows your browser’s
            language).
          </li>
          <li>
            <strong>Let Event Administrators find me in the operator search</strong>: off unless you
            turn it on. Event Administrators then see your name, callsign, county or region and
            kinds of gear when looking for operators near their events, and can have HamComms invite
            you.
          </li>
        </ul>
        <h3>Gear</h3>
        <p>
          On <strong>Gear</strong>, operators list what they could bring to an event. Each item has
          a Category, an optional Description (make and model), a Quantity and Notes. Radio
          categories also have bands, modes, other bands and power output. Operators offer items
          from this list when they ask to work an event, and Administrators can find people by gear
          on the <a href="#operators">Operators</a> page.
        </p>
        <h3>Password and sign-in email (Security and data)</h3>
        <ul>
          <li>
            <strong>Change password</strong> needs the current password, and signs you out on your
            other devices.
          </li>
          <li>
            Under <strong>Sign-in email</strong>, <strong>Change email</strong> asks for the new
            address and your password, then <strong>Send confirmation link</strong> emails a link to
            the new address. The change happens only when that link is used, within 24 hours. The
            old address is told about the request. Until then you keep signing in with the old
            address, and you can <strong>Cancel the change</strong>.
          </li>
          <li>
            An Administrator can also change someone’s sign-in email on the{' '}
            <a href="#operators">Operators</a> page; that takes effect at once.
          </li>
        </ul>
        <h3>Theme</h3>
        <p>
          The <strong>Dark</strong>, <strong>Light</strong> and <strong>Auto</strong> buttons in the
          top bar choose the colors. Auto follows your device’s setting. Your choice is saved to
          your profile, so it follows you to other devices. On a small phone the top bar has no room
          for them: they are under <strong>Theme</strong> in the profile menu (the button with your
          callsign) instead, and Help and About show as icons.
        </p>
        <h3>The profile menu</h3>
        <p>
          The button with your callsign (or your name) at the right of the top bar opens the profile
          menu. It shows who is signed in, with your email and role, and has{' '}
          <strong>Profile</strong> and <strong>Sign out</strong>. Press Escape or click elsewhere to
          close it. <strong>Sign out</strong> is also at the bottom of the Profile page.
        </p>
      </>
    ),
  },
  {
    id: 'home',
    title: 'Home: assignments, invitations and groups',
    content: (
      <>
        <p>
          <strong>Home</strong> is each person’s own page and where they land after signing in. Each
          part is in its own panel; lists show five items, with <strong>Show all</strong> for the
          rest, and every item opens its own page. Operators switch between three parts with the
          keys at the top: <strong>Home</strong> (the panels below), <strong>My History</strong>{' '}
          (see <a href="#history">Participation history</a>) and <strong>Invite People</strong> (see{' '}
          <a href="#invitations">Invitations</a>). After-action reports are under{' '}
          <strong>Reports</strong> in the side menu, and on each event’s Reports page.
        </p>
        <ul>
          <li>
            <strong>To answer</strong> (only when there is something): event and group invitations
            sent to you, and requests to vouch for someone, each with a link to answer it.
          </li>
          <li>
            <strong>My assignments</strong> shows the next assignment in full, then a list of later
            ones, and <strong>Past assignments</strong> folded away underneath.
          </li>
          <li>
            <strong>Events I manage</strong>, for event managers and Event Organizers: upcoming
            events, your role in each, and how many operators are still needed.
          </li>
          <li>
            <strong>My requests</strong> lists your requests to work events, with each request’s
            status (Pending, Assigned, Not assigned or Withdrawn).
          </li>
          <li>
            <strong>Invitations I’ve sent</strong> that are still open: to join HamComms, to work an
            event, or to join a group. Members are shown by name and callsign; new people by the
            address you typed. Each links to where it can be resent or withdrawn.
          </li>
          <li>
            <strong>My groups</strong>, with each group’s kind and your role; Group Managers also
            see how many requests to join are waiting.
          </li>
          <li>
            <strong>System status</strong>, for Administrators only: whether HamComms’s server and
            database are working.
          </li>
        </ul>
        <p>
          Home used to be called Mine, at <code>/mine</code>; old links and bookmarks still open it.
        </p>
        <h3>An assignment’s page</h3>
        <p>
          Selecting an assignment opens <strong>My assignment</strong>: the event, station, the
          operator’s own hours and the station’s open hours, all in event time, and how full the
          station’s team is. Four keys lead on:
        </p>
        <ul>
          <li>
            <strong>Directions</strong> opens a map, if the station has a map location.
          </li>
          <li>
            <strong>Station docs</strong> opens the event’s documentation.
          </li>
          <li>
            <strong>My team</strong> opens the event’s Team page.
          </li>
          <li>
            <strong>Submit AAR</strong> opens the event’s reports, from event day.
          </li>
        </ul>
        <p>
          If the station requires gear, a <strong>Bring</strong> checklist lists it. Ticks are a
          personal packing aid and are saved only on that device.
        </p>
      </>
    ),
  },
  {
    id: 'events',
    title: 'Events and the calendar',
    content: (
      <>
        <p>
          <strong>Events</strong> has three tabs, switched with the keys at the top:{' '}
          <strong>My Events</strong>, <strong>Calendar</strong> and <strong>Event Search</strong>.
          It opens on My Events, or on Event Search if you have no upcoming events of your own. Each
          event shows its dates, status, region, number of stations and slots, how many operators it
          still needs, the gear it needs, how far away it is, and what connects you to it. The
          Calendar and Events I manage used to be separate pages; their old links open the matching
          tab.
        </p>
        <h3>My Events</h3>
        <p>
          Your upcoming events: those you run (or your group runs), coordinate, are assigned to,
          have asked to work or are invited to, and for Event Organizers the events they are linked
          to. Past events are folded away under <strong>Past events</strong>. Event Administrators
          also find <strong>New event</strong> here, events other Event Administrators have offered
          them under <strong>Offered to you</strong>, and their <strong>Archived</strong> events.
        </p>
        <h3>Event Search</h3>
        <p>
          Every event you can see (Event Organizers see only theirs). Operators start with every
          event, their groups’ events first, then those open for requests, nearest first (with a
          home location set in your profile). The <strong>Filters</strong> narrow it down:
        </p>
        <ul>
          <li>
            <strong>Near</strong> your home location, or <strong>a place</strong> you look up or
            choose on the map, and <strong>Within</strong> a distance (in miles or kilometres, as
            chosen in your profile).
          </li>
          <li>
            <strong>Type</strong>, <strong>Run by</strong> (one of your groups),{' '}
            <strong>Region</strong> (county, state or country code), <strong>From</strong> and{' '}
            <strong>To</strong> dates, and <strong>Gear needed</strong>.
          </li>
          <li>
            <strong>Open for requests</strong>, <strong>Still needs operators</strong> (a station is
            short at some time of its day, counted from the shifts) and{' '}
            <strong>Needs gear I have</strong> (a kind of gear listed in your profile).
          </li>
          <li>
            <strong>Sort by</strong> date, distance or your groups first.{' '}
            <strong>Show all events</strong> clears the filters. The filters are part of the page’s
            address, so a search can be bookmarked.
          </li>
        </ul>
        <h3>Calendar</h3>
        <p>
          The <strong>Calendar</strong> tab shows the events you can see three ways, chosen with the
          keys under the tabs:
        </p>
        <ul>
          <li>
            <strong>Month</strong>: a month grid, with buttons for the previous month,{' '}
            <strong>This month</strong> and the next month.
          </li>
          <li>
            <strong>List</strong>: upcoming and past events. Operators see a{' '}
            <strong>Request to work</strong> button on events that are open for requests, or their
            request’s status if they have one.
          </li>
          <li>
            <strong>Mine</strong>: events you have asked to work or coordinate.
          </li>
        </ul>
        <h3>Creating an event</h3>
        <p>
          On <strong>Events</strong> › <strong>My Events</strong>, choose <strong>New event</strong>{' '}
          (Event Administrators only). You own the events you create. Enter the Event name, the{' '}
          <strong>Kind of event</strong> (foot race, parade, emergency exercise and so on), First
          day and Last day, and optionally the Venue and Tracking method. Then:
        </p>
        <ul>
          <li>
            <strong>Place</strong>: type an address or place under <strong>Address or place</strong>{' '}
            and choose <strong>Look up place</strong>. Pick the right match: HamComms fills in the
            country, region (state or province), county or district, city or town and map point, and
            sets the time zone for that place. If the lookup can’t find it, or isn’t available, type
            them yourself: at least the <strong>Country code</strong> (e.g. US),{' '}
            <strong>Region</strong> and <strong>County or district</strong>. These are how operators
            find events near them.
          </li>
          <li>
            <strong>The map</strong> (where your HamComms has maps): the place’s point is shown on
            it. Click or tap the map, or drag the marker, to move the point; without a mouse, move
            the map with the arrow keys and choose <strong>Use the map’s centre</strong>.{' '}
            <strong>Find the address</strong> looks up what is at the point, and{' '}
            <strong>Use this address</strong> fills in the place, region and time zone from it.
          </li>
          <li>
            <strong>Time zone</strong>: station times are entered and shown in this zone.
          </li>
          <li>
            <strong>Status</strong>: new events start as a <strong>Draft</strong>, which only the
            event’s managers can see. Change it to Planned or Open for requests when it’s ready.
            Event managers can also change the status without opening the form: select the status
            next to the event’s name (on its page, or on its card in My Events, Event Search or the
            Calendar list) and choose the new one. Only the event’s Event Administrator can cancel
            it or bring it back, and cancelling asks first, since its assigned operators are
            emailed.
          </li>
          <li>
            <strong>Who can see it</strong>: <strong>Public</strong> (every operator can see it and
            ask to work it; you can also keep its summary off the public page) or{' '}
            <strong>Invite only</strong> (only the operators you invite, see{' '}
            <a href="#event-invitations">Event invitations</a>).
          </li>
        </ul>
        <p>
          Choose <strong>Create event</strong>, then add stations and documentation.
        </p>
        <h3>Copying an event</h3>
        <p>
          To start next year’s event from this year’s, open the event’s <strong>Overview</strong>{' '}
          and, under <strong>Event Administrator</strong>, enter a <strong>New event name</strong>{' '}
          and <strong>New first day</strong>, then choose <strong>Copy event</strong>. Stations
          (moved to the new dates), their required gear, frequencies, contacts, documentation,
          guidelines and files are copied, with the kind of event, place and visibility. The copy
          starts as a Draft. Coordinators, Event Organizer logins, invitations, requests and
          staffing are not copied; each event gets its own. The Overview lists the{' '}
          <strong>Earlier years</strong> an event was copied from.
        </p>
        <h3>An event’s pages</h3>
        <p>
          Inside an event, keys switch between Overview, Stations, Frequencies, Docs and Guidelines,
          and then, depending on your part in the event, Coverage, Requests, Team, Schedule, Reports
          and Request to Work.
        </p>
        <h3>The Overview</h3>
        <ul>
          <li>
            <strong>Public summary</strong> (event managers): opens the summary visitors see on the
            public page, and says why if the event isn’t listed. It shows only the kind of event,
            county, state and country, the month and number of days, stations and positions (and how
            many are open), the gear needed and whether requests are open; never the name, exact
            dates, place, stations or people. Only Public events, not kept off the public page,
            appear there, and not drafts, cancelled, completed, suspended or past events.
          </li>
          <li>
            <strong>Details</strong>: <strong>Edit details</strong> changes the name, dates, time
            zone, venue, tracking method and status. The details also show the event’s{' '}
            <strong>Event Administrator</strong>.
          </li>
          <li>
            <strong>Event organizer contacts</strong>: people at the event, such as the event
            director or medical lead, with phone, email and notes. Everyone who can see the event
            sees them. A contact can be linked to their Event Organizer login.
          </li>
          <li>
            <strong>Event Coordinators</strong>: the event’s Event Administrator chooses an operator
            involved in their events under <strong>Add an Event Coordinator</strong>, or types
            anyone’s callsign under <strong>Or add one by callsign</strong>. The new Coordinator is
            emailed, and their name, callsign, email and mobile phone become visible to the event’s
            Event Organizers.
          </li>
          <li>
            <strong>Event Organizer logins</strong> (event managers only): see{' '}
            <a href="#invitations">Invitations</a>.
          </li>
          <li>
            <strong>Event Administrator</strong> (the event’s own Event Administrator): Copy event,{' '}
            <strong>Archive event</strong> and <strong>Delete event</strong>. Deleting removes the
            event’s stations, documentation and files and can’t be undone; archiving keeps its
            history (see <a href="#archive">Archive</a>).
          </li>
          <li>
            <strong>Transfer</strong> (its Event Administrator, or an Administrator): see{' '}
            <a href="#event-admins">Event Administrators</a>.
          </li>
          <li>
            <strong>Suspension</strong> (Administrators): a suspended event is hidden from everyone
            except its managers and the Administrators. Enter a <strong>Reason</strong>, which is
            emailed to the event’s Event Administrator, and choose <strong>Suspend event</strong>;{' '}
            <strong>Lift the suspension</strong> shows it again. Its managers see the reason at the
            top of the event.
          </li>
        </ul>
        <h3>Event status</h3>
        <p>An event’s status is set by hand under Edit details:</p>
        <ul>
          <li>
            <strong>Draft</strong>: being prepared; only the event’s managers see it.
          </li>
          <li>
            <strong>Planned</strong>: being set up.
          </li>
          <li>
            <strong>Open for requests</strong>: operators can ask to work it. New requests can be
            made only in this status.
          </li>
          <li>
            <strong>Staffed</strong>: staffing is done.
          </li>
          <li>
            <strong>Completed</strong>: the event is over. Mark every event Completed when it’s
            done: only completed events count in people’s participation history.
          </li>
          <li>
            <strong>Cancelled</strong>: only the event’s Event Administrator can cancel it, or
            un-cancel it. Coordinators can change the other statuses.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'event-admins',
    title: 'Event Administrators',
    content: (
      <>
        <p>
          Any Operator can become an Event Administrator; no approval is needed. Event
          Administrators see volunteers’ contact details, so two steps come first.
        </p>
        <h3>Becoming one</h3>
        <ol>
          <li>
            Set up <strong>Two-step sign-in</strong> on your <strong>Profile</strong>, under{' '}
            <strong>Security and data</strong>.
          </li>
          <li>
            Under <strong>Event Administrator</strong> on the Profile’s Details, choose{' '}
            <strong>Become an Event Administrator</strong>. Read the agreement, tick{' '}
            <strong>I have read and accept</strong> and choose{' '}
            <strong>Become an Event Administrator</strong>. It takes effect at once.
          </li>
        </ol>
        <p>
          When the Administrators publish a new version of the agreement, a banner asks you to
          accept it, and your events are read-only to you until you do.
        </p>
        <p>
          Administrators already have every Event Administrator right, so their Profile says so
          instead of offering the upgrade.
        </p>
        <h3>Your events</h3>
        <p>
          <strong>Events</strong> › <strong>My Events</strong> lists the events you run and
          coordinate, events other Event Administrators have offered you, and your archived events.
        </p>
        <h3>Transferring an event</h3>
        <p>
          On the event’s Overview, under <strong>Transfer</strong>, choose{' '}
          <strong>Transfer event</strong>, pick an Event Administrator under{' '}
          <strong>Offer it to</strong> and choose <strong>Send offer</strong>. They are emailed, and
          nothing changes until they choose <strong>Accept</strong> on My Events.{' '}
          <strong>Withdraw the offer</strong> cancels it. Administrators can transfer any event the
          same way.
        </p>
        <h3>Giving up the role</h3>
        <p>
          Under <strong>Event Administrator</strong> on your Profile, choose{' '}
          <strong>Give up the role</strong>. Transfer your events first: events you still own become
          read-only until an Administrator transfers them. An Administrator can also remove the
          role, with a reason that is emailed to you (see <a href="#users">Users</a>).
        </p>
      </>
    ),
  },
  {
    id: 'event-invitations',
    title: 'Event invitations',
    content: (
      <>
        <p>
          An event’s managers can invite operators to work it, from the event’s{' '}
          <strong>Invitations</strong> page. Invited operators are emailed, see the event marked{' '}
          <strong>Invited</strong>, and can ask to work it or decline. Invitations matter most for{' '}
          <strong>Invite only</strong> events, which nobody else can see, but they work for Public
          events too.
        </p>
        <ul>
          <li>
            Under <strong>Callsigns or email addresses</strong>, enter one per line and choose{' '}
            <strong>Send invitations</strong>. Members can be given by callsign or email.
          </li>
          <li>
            Someone who isn’t a member yet is invited by email: they get an invitation to join
            HamComms that also invites them to the event. This vouches for them, so it needs an
            account at least 14 days old, and each event manager can invite up to 50 new people a
            week (both set by the Administrators).
          </li>
          <li>
            The list shows each invitation’s status: Invited, Requested (they asked to work it),
            Declined or Withdrawn. <strong>Withdraw</strong> cancels one that hasn’t been answered.
          </li>
        </ul>
        <h3>Finding operators</h3>
        <p>
          The event’s Event Administrators also see <strong>Find operators</strong>: operators who
          chose to be found (in their profile), within a distance of the event, optionally with a
          kind of gear. It shows their name, callsign, county or region, distance and gear, never
          their contact details or home. <strong>Invite</strong> sends them an event invitation from
          HamComms, as above; the invitation list shows members by name and callsign, not by email
          address. The event needs a looked-up place first.
        </p>
        <p>
          If an event becomes Invite only after operators have already asked to work it, they keep
          seeing it.
        </p>
      </>
    ),
  },
  {
    id: 'groups',
    title: 'Groups',
    content: (
      <>
        <p>
          <strong>Groups</strong> are teams and verified clubs. Members join any number of groups. A
          group can own events, which all its Group Managers run, and an event can be limited to a
          group’s members.
        </p>
        <p>
          The Groups page has three keys: <strong>My Groups</strong> (yours),{' '}
          <strong>Find Groups</strong> (every group you can see, searchable by name or region) and,
          for Event Administrators, <strong>New Group</strong>. It opens on My Groups, or on Find
          Groups if you aren’t in one.
        </p>
        <h3>Starting and running a group</h3>
        <ul>
          <li>
            Event Administrators choose <strong>New Group</strong> on <strong>Groups</strong>, and
            become its first <strong>Group Manager</strong>. Choose how people join:{' '}
            <strong>anyone can join</strong>, a Group Manager <strong>approves each request</strong>
            , or <strong>invite only</strong>. An invite-only group is hidden from the directory and
            from everyone outside it; only people a Group Manager invites can join.
          </li>
          <li>
            On the group’s page, Group Managers approve requests to join, remove members, make other
            Event Administrators Group Managers (<strong>Make Group Manager</strong>), invite people
            by callsign or email, and email every member. A group always has at least one Group
            Manager. People who aren’t members of HamComms yet, invited by email, get an invitation
            to HamComms that also joins them to the group; these count towards the weekly limit for
            event invitations, and need the Group Manager’s account to be 14 days old.
          </li>
          <li>
            Members see each other’s names and callsigns, and the phone and email of those who share
            them with their groups (Profile).
          </li>
        </ul>
        <h3>Group events</h3>
        <ul>
          <li>
            When creating an event, <strong>Run it as</strong> picks a group you manage: all its
            Group Managers then run it. An existing event can be handed to a group from its
            Overview, under <strong>Transfer</strong>.
          </li>
          <li>
            Under <strong>Who can see it</strong>, <strong>Group</strong> limits an event to the
            members of a group you manage. Joining the group shows them the event; leaving hides it
            again, unless they have already asked to work it.
          </li>
          <li>
            Members can choose <strong>Email me when this group opens an event for requests</strong>{' '}
            on the group’s page.
          </li>
        </ul>
        <h3>Verified clubs</h3>
        <p>
          A group is shown as a <strong>Verified club</strong> only after an Administrator has
          confirmed with the club’s representative that the club is involved. Start the club as a
          group with <strong>New Group</strong> if it isn’t on HamComms yet; then, as its Group
          Manager, choose <strong>Apply to be a verified club</strong> under{' '}
          <strong>Become a verified club</strong> at the top of its page. It works as a team until
          approved, and the panel shows the application while it waits, with{' '}
          <strong>Withdraw the application</strong>. A verified club’s name and callsign are
          protected, and changing them needs an Administrator’s approval.
        </p>
        <h3>Helpers not on HamComms</h3>
        <p>
          Some people help at stations without a HamComms account: setting up, cleaning up,
          supporting, or operating. A group keeps them under{' '}
          <strong>Helpers not on HamComms</strong> on its page. Group Managers (and Administrators)
          choose <strong>Add a helper</strong>: a name, and optionally a callsign, a mobile phone
          (only with the person’s permission), notes and the gear they bring. A helper’s callsign
          can’t be one a member has. The group’s members see its helpers; <strong>History</strong>{' '}
          lists the events each has worked.
        </p>
        <p>
          <strong>Remove</strong> deletes a helper’s phone, notes and gear and their future
          assignments; the events they worked stay in the history under their name.
        </p>
        <p>
          When someone joins HamComms with a helper’s callsign, the group’s Group Managers are
          emailed and see <strong>Is this one of your helpers?</strong> on the group page.{' '}
          <strong>Same person</strong> moves the helper’s last 60 days of helping, and any future
          assignments, to the new member, and removes the helper. <strong>Not the same</strong>{' '}
          leaves both as they are. The new member isn’t told about the match.
        </p>
      </>
    ),
  },
  {
    id: 'stations',
    title: 'Stations',
    content: (
      <>
        <p>
          An event’s <strong>Stations</strong> page lists its aid stations, checkpoints and net
          control. Administrators and the event’s Coordinators add, edit and remove them; everyone
          who can see the event can read them.
        </p>
        <p>
          Where your HamComms has maps, the stations with a point are shown on a map above the list,
          marked with their numbers, Net Control ringed. Mobile stations have no fixed place and
          appear only in the list. Zoom with the + and − keys (or the keyboard’s + and −), and drag
          or use the arrow keys to move around.
        </p>
        <h3>Adding a station</h3>
        <p>
          Choose <strong>Add station</strong> and fill in:
        </p>
        <ul>
          <li>
            <strong>Number</strong>: shown with two digits, such as 00 or 07. A new station gets the
            lowest free number, counting from 00. Two stations in an event can’t share a number.
          </li>
          <li>
            <strong>Name</strong>.
          </li>
          <li>
            <strong>Opens</strong> and <strong>Closes</strong>: in event time, the time zone set in
            the event’s details.
          </li>
          <li>
            <strong>Operator slots</strong>: how many operators the station needs at once.
          </li>
          <li>
            <strong>Location</strong>, <strong>Latitude</strong> and <strong>Longitude</strong>{' '}
            (optional). With coordinates, the station shows a <strong>Map</strong> link, and
            operators get Directions on their assignment. Where maps are available, set the point on
            the map below the fields, which starts at the event’s place and shows the other stations
            faintly: click, tap or drag the marker, or use the map’s centre. Then{' '}
            <strong>Find the address</strong> and <strong>Use this address</strong> to fill in the
            Location.
          </li>
          <li>
            <strong>Mobile</strong>: for a station that moves along the course, such as a sag
            vehicle, a sweep or a shadow. Instead of a fixed point, describe its{' '}
            <strong>Route or area</strong>.
          </li>
          <li>
            <strong>Notes</strong> (optional): access directions, power, shelter.
          </li>
          <li>
            <strong>Required gear</strong> (optional): <strong>Add required gear</strong> adds a
            gear category and quantity. Not every station needs gear.
          </li>
        </ul>
        <h3>Net Control</h3>
        <p>
          Switch on{' '}
          <strong>Net Control: this station coordinates the event’s communications</strong> for the
          station that runs the net. An event has one Net Control. Marking another station moves Net
          Control to it; the form tells you which station it replaces.
        </p>
        <h3>When station hours change</h3>
        <ul>
          <li>Shifts that covered the station’s whole window follow the new hours.</li>
          <li>Other shifts are cut to fit the new hours.</li>
          <li>
            Shifts left entirely outside the new hours are removed, and the operator is emailed.
          </li>
        </ul>
        <p>
          Removing a station removes its assignments, and the people assigned are emailed. Their
          requests go back to Pending unless they have another assignment in the event.
        </p>
      </>
    ),
  },
  {
    id: 'frequencies',
    title: 'Frequencies',
    content: (
      <>
        <p>
          An event’s <strong>Frequencies</strong> page lists the simplex and repeater frequencies
          for that event. Everyone who can see the event can read it, and it appears on the
          schedule. Administrators and the event’s Coordinators edit it.
        </p>
        <p>
          Choose <strong>Add frequency</strong> and fill in:
        </p>
        <ul>
          <li>
            <strong>Priority</strong>: Primary, Secondary, Backup or Other.
          </li>
          <li>
            <strong>Name or use</strong> (optional), such as Course net, Medical or Logistics.
          </li>
          <li>
            <strong>Type</strong>: Simplex or Repeater.
          </li>
          <li>
            For simplex, the <strong>Frequency (MHz)</strong>, such as 146.520.
          </li>
          <li>
            For a repeater, the <strong>Output frequency (MHz)</strong> (what operators listen on)
            and the <strong>Offset (MHz)</strong>, such as +0.600 or -5.000. HamComms shows the
            frequency operators transmit on, worked out from the two. A Repeater callsign can be
            added.
          </li>
          <li>
            <strong>Mode</strong> (FM, Narrow FM, AM, USB, LSB, DMR, D-STAR, System Fusion, P25 or
            Other) and <strong>Tone</strong>: None, a PL tone on transmit, tone squelch, or a DCS
            code.
          </li>
          <li>
            <strong>Notes for operators</strong> (optional): talkgroup, linking, coverage and so on.
          </li>
        </ul>
        <p>
          Use <strong>Edit</strong> and <strong>Remove</strong> on each frequency to change the
          list.
        </p>
      </>
    ),
  },
  {
    id: 'documentation',
    title: 'Documentation and guidelines',
    content: (
      <>
        <p>
          Each event has two pages of formatted text, reached with the <strong>Docs</strong> and{' '}
          <strong>Guidelines</strong> keys:
        </p>
        <ul>
          <li>
            <strong>Documentation</strong>: course notes, frequency plans and anything operators
            should read first.
          </li>
          <li>
            <strong>Guidelines</strong>: operating procedures, check-in instructions and what to
            wear.
          </li>
        </ul>
        <p>
          Everyone who can see the event can read them. Administrators and the event’s Coordinators
          choose <strong>Edit</strong>, use the toolbar (Heading, Subheading, Bold, Italic, Bullets,
          Numbered, Quote and Link), then <strong>Save</strong>. Editing these pages doesn’t email
          anyone.
        </p>
        <h3>Files</h3>
        <p>
          The Documentation page also holds the event’s files, such as maps and forms. Event
          managers add one with <strong>Attach a file</strong> and remove it with{' '}
          <strong>Remove</strong>. HamComms accepts:
        </p>
        <ul>
          <li>PDF</li>
          <li>images (PNG, JPEG, GIF, WebP)</li>
          <li>plain text (including CSV and Markdown)</li>
          <li>Word, Excel and PowerPoint (.docx, .xlsx, .pptx)</li>
          <li>OpenDocument (.odt, .ods, .odp)</li>
        </ul>
        <p>
          Older .doc and .xls files are refused; save them in a newer format first. Files have a
          size limit (20 MB unless whoever looks after the server has changed it). HamComms checks
          what a file really contains, not just its name.
        </p>
      </>
    ),
  },
  {
    id: 'requests',
    title: 'Requests to work',
    content: (
      <>
        <p>
          Operators (including Coordinators and Administrators) ask to work an event with the
          <strong>Request to Work</strong> key on the event’s Overview, which opens the request form
          right there, from the event’s <strong>Request to Work</strong> page, or with{' '}
          <strong>Request to work</strong> on the calendar’s list. Once sent, the Overview and the
          Request to Work page both show the request, with Change request and Withdraw. Each
          operator has one request per event.
        </p>
        <h3>What a request says</h3>
        <ul>
          <li>
            <strong>Your availability</strong>: Available, Maybe or Not available. “Not available”
            tells the Coordinators you can’t come; it needs no stations or gear.
          </li>
          <li>
            <strong>Stations, in order of preference</strong>: choose stations with{' '}
            <strong>Add a station</strong> (each shows its open hours in event time) and reorder
            them. Instead of, or after, listed stations, operators can switch on{' '}
            <strong>Any station where I’m needed</strong>. A request needs at least one station or
            Any station.
          </li>
          <li>
            <strong>Gear you can bring</strong>: ticked from the operator’s gear list.
          </li>
          <li>
            <strong>I’m available for only part of the event</strong>: adds{' '}
            <strong>Available from</strong> and <strong>Available until</strong>, in event time.
          </li>
          <li>
            <strong>Notes for the Coordinator</strong> (optional).
          </li>
        </ul>
        <h3>When requests can be made</h3>
        <ul>
          <li>New requests only while the event is Open for requests.</li>
          <li>
            An existing request can be changed (<strong>Change request</strong>) or withdrawn (
            <strong>Withdraw</strong>) until the event starts, even after requests close. An event
            starts when its first station opens.
          </li>
          <li>
            Withdrawing after requests close is final: HamComms warns that a new request can’t be
            sent.
          </li>
          <li>Nothing can be made or changed once the event has started, or if it’s cancelled.</li>
        </ul>
        <h3>The Requests page</h3>
        <p>
          Administrators and the event’s Coordinators see a <strong>Requests</strong> page, grouped
          by status: Pending, Assigned, Not assigned and Withdrawn. Each request shows the person’s
          availability, stations, gear offered, notes and any assignments.
        </p>
        <ul>
          <li>
            <strong>Assign to</strong> a requested station assigns the person there (see{' '}
            <a href="#coverage">Coverage and staffing</a> for warnings).
          </li>
          <li>
            <strong>Not needed</strong> marks a pending request Not assigned;{' '}
            <strong>Back to pending</strong> undoes it.
          </li>
          <li>
            <strong>Email operators</strong> sends a message to everyone assigned to the event, or
            everyone who requested it. Replies come to you.
          </li>
        </ul>
        <p>
          A request becomes Assigned when the person has an assignment in the event, and goes back
          to Pending when the last one is removed. Withdrawing a request removes the person’s
          assignments in that event and emails the event’s Coordinators.
        </p>
      </>
    ),
  },
  {
    id: 'coverage',
    title: 'Coverage and staffing',
    content: (
      <>
        <p>
          An event’s <strong>Coverage</strong> page shows how well the stations are staffed over
          event day, and is where Administrators and the event’s Coordinators assign people. Event
          Organizers see it read-only.
        </p>
        <p>
          Coverage is about time, not head counts. Each assignment is a <em>shift</em> with its own
          hours inside the station’s open hours. A station is fully staffed when it has as many
          operators on duty as its Operator slots at every moment it is open.
        </p>
        <h3>Reading the screen</h3>
        <ul>
          <li>
            The header shows the dates, a countdown to event day, how many stations are fully
            staffed and what share of hours is covered.
          </li>
          <li>
            The <strong>Time cursor</strong> shows one moment of event day, with how many operators
            are <strong>On duty</strong> against how many are needed, and which stations are{' '}
            <strong>Open</strong>.
          </li>
          <li>
            The <strong>Scope</strong> charts operators on duty against needed for every hour. Click
            an hour to move the time cursor (the blue line) to it.
          </li>
          <li>
            The <strong>Waterfall</strong> has one row per station across its open hours; brighter
            means more operators on duty. <strong>Show as table</strong> shows the same as a table.
          </li>
        </ul>
        <h3>The tuning knob</h3>
        <p>
          On larger screens, turn the knob to move the time cursor in 15-minute steps: use the mouse
          wheel over it, drag sideways, or use the arrow keys (Page Up and Page Down jump further,
          Home and End go to the start and finish). On phones, the −1H, −15M, +15M and +1H buttons
          do the same.
        </p>
        <h3>Staffing a station</h3>
        <p>
          Select a station to open its staffing panel below: its bar or name in the waterfall, its
          chip under the time cursor, its card on a phone, or <strong>Open</strong> in the table.
          Stations light up under the pointer to show they can be chosen. This is also where you
          assign yourself to one of your events: choose <strong>Assign myself</strong> above the
          search. It isn’t available while you’re assigned somewhere else at the same time; the note
          under it says where.
        </p>
        <p>The panel has:</p>
        <ul>
          <li>
            <strong>Still needed</strong> lists the times the station is short. Selecting one fills
            in the hours to assign.
          </li>
          <li>
            <strong>On duty</strong> lists who is assigned and their hours. <strong>Hours</strong>{' '}
            changes a shift, <strong>Move</strong> sends it to another station, and{' '}
            <strong>Remove</strong> takes it away.
          </li>
          <li>
            <strong>Required gear</strong> shows, for each category the station needs, how many the
            assigned operators offered in their requests, and how many are short. Operators assigned
            without a request count as offering nothing.
          </li>
          <li>
            <strong>Assign an operator</strong>: set the hours to fill, then choose{' '}
            <strong>Assign</strong> next to a person. The list shows people who requested the event;
            search by name or callsign, or choose <strong>Include my groups</strong> to add the
            members of the groups you manage or belong to. The event’s own managers (its Event
            Administrator and Coordinators) can always be assigned, so you can assign yourself. You
            can assign only these people: to staff anyone else, invite them to the event (see{' '}
            <a href="#event-invitations">Event invitations</a>) and assign them once they ask to
            work it. Each person gets those hours cut to what they said they can work.
          </li>
          <li>
            <strong>Helpers not on HamComms</strong> of your groups (see{' '}
            <a href="#groups">Groups</a>) are listed below the operators. Assign them the same way:
            they fill a slot, the gear they bring counts toward the station’s gear, and they get no
            email. They show as <strong>Not on HamComms</strong> on the station, Team page and
            schedule; their phone, notes and gear are shown only to the event’s managers and their
            group’s members.
          </li>
        </ul>
        <h3>Warnings and capacity</h3>
        <p>
          HamComms warns (and asks you to confirm with “Assign anyway?”) when the person is already
          at another station at overlapping times in any event, is available only at other times,
          said they are not available, or withdrew their request. It also asks when the station is
          already full at some of those hours: confirming <em>overstaffs</em> it, which is fine when
          you want extra people there. There is no limit, and an overstaffed station shows as fully
          staffed. A full station’s panel still offers <strong>Assign an operator</strong>,{' '}
          <strong>Assign myself</strong>, <strong>Move</strong> and <strong>Hours</strong>, all with
          the same question. HamComms refuses to assign the same person to the same station twice,
          and a station’s Operator slots can’t be lowered below the number on duty at once (remove
          or move people first).
        </p>
        <h3>Emails</h3>
        <p>
          Operators are emailed when they are assigned, moved or removed; when their station’s name,
          number, hours or location change; and when the event’s name, dates, time zone or venue
          change or the event is cancelled.
        </p>
      </>
    ),
  },
  {
    id: 'team',
    title: 'Team and attendance',
    content: (
      <>
        <p>
          An event’s <strong>Team</strong> page lists who is at each station, with each person’s
          hours. Administrators, the event’s Coordinators and Event Organizers, and everyone
          assigned to the event can see it.
        </p>
        <p>
          Phone numbers and email addresses appear only when the viewer may see them: for people who
          chose to share them, and always for event managers (see{' '}
          <a href="#roles">Roles and what they can do</a>).
        </p>
        <h3>Marking attendance</h3>
        <p>
          After the event, Administrators and the event’s Coordinators mark who worked. Once a shift
          has started, it shows two buttons, <strong>Worked</strong> and <strong>No-show</strong>.
          Choosing the pressed button again clears the mark.
        </p>
        <p>
          Since most people turn up, <strong>Mark everyone worked</strong> marks every started shift
          that isn’t marked yet in one step. Then mark any no-shows by hand.
        </p>
        <p>
          No-shows don’t count in the person’s participation history (see{' '}
          <a href="#history">Participation history</a>), and someone marked a no-show at a station
          can’t write a report for it.
        </p>
      </>
    ),
  },
  {
    id: 'schedule',
    title: 'Schedule, printing and export',
    content: (
      <>
        <p>
          An event’s <strong>Schedule</strong> page puts everything operators need in one place:
          event details, time zone, contacts and Coordinators, frequencies, and each station with
          its hours and operators. Stations with gaps show what is not staffed.
        </p>
        <p>
          The same people who can see the Team page can see the schedule: Administrators, the
          event’s Coordinators and Event Organizers, and its assigned operators. Contact details
          follow each person’s sharing choice, in every format.
        </p>
        <h3>Print, PDF and CSV</h3>
        <ul>
          <li>
            <strong>Print</strong> prints the schedule in black on white, in any theme. It fits both
            Letter and A4 paper.
          </li>
          <li>
            <strong>Download PDF</strong> makes a PDF on the paper chosen under{' '}
            <strong>PDF paper</strong> (Letter or A4). If it fails, print to PDF instead.
          </li>
          <li>
            <strong>Download CSV</strong> downloads the schedule as a spreadsheet file.
          </li>
        </ul>
        <h3>Gear summary</h3>
        <p>
          Administrators and the event’s Coordinators also see a <strong>Gear summary</strong>: the
          gear required at each station, against what the assigned operators offered.
        </p>
      </>
    ),
  },
  {
    id: 'reports',
    title: 'After-action reports',
    content: (
      <>
        <p>
          After-action reports record what went well, what didn’t, and what to change next time.
          Each has three sections: <strong>What went well</strong>,{' '}
          <strong>Issues encountered</strong> and <strong>Recommendations</strong>.
        </p>
        <h3>Who writes them</h3>
        <ul>
          <li>
            <strong>Station reports</strong>: an operator assigned to a station, and not marked a
            no-show, can write one report for that station.
          </li>
          <li>
            <strong>Event reports</strong>: Administrators and the event’s Coordinators can write
            one event-level report each.
          </li>
          <li>
            Reports can be written from event day (in the event’s time zone), never for cancelled
            events.
          </li>
        </ul>
        <p>
          Write one from the event’s <strong>Reports</strong> page (<strong>Write a report</strong>{' '}
          or <strong>Write an event report</strong>), or with <strong>Submit AAR</strong> on an
          assignment.
        </p>
        <h3>Editing and attachments</h3>
        <p>
          The author can choose <strong>Edit report</strong>, and add or remove attachments with{' '}
          <strong>Attach a photo, log or document</strong>, for a number of days after first
          submitting it. The report shows the last day. The number of days is set in{' '}
          <a href="#settings">Settings</a> (14 unless you change it). Attachments accept the same
          file types as event documentation.
        </p>
        <h3>Reading and searching</h3>
        <p>
          An event’s reports are read by its managers, the operators assigned to it and the members
          of the group that owns it, and by everyone when its Event Administrator shares them. Event
          Organizers can’t read them. <strong>Reports</strong> in the side menu (on a phone, the
          bottom bar) lists the reports you can read, newest first. Search with{' '}
          <strong>Search the text</strong>, which also finds related word forms (“battery” finds
          “batteries”), and filter by Event, Station, Author and event dates.
        </p>
        <p>
          Administrators can <strong>Archive report</strong> to take a report out of the lists (see{' '}
          <a href="#archive">Archive</a>).
        </p>
      </>
    ),
  },
  {
    id: 'history',
    title: 'Participation history',
    content: (
      <>
        <p>
          Each operator’s <strong>My History</strong> (a key on Home) lists the events they have
          worked, newest first. Administrators see anyone’s history on their{' '}
          <a href="#operators">Operators</a> page, and event managers see the history of operators
          who asked to work their events there.
        </p>
        <h3>What counts</h3>
        <ul>
          <li>Assignments in events marked Completed. Mark events Completed when they’re over.</li>
          <li>Shifts marked as a no-show are left out.</li>
        </ul>
        <h3>Earlier events</h3>
        <p>
          Events worked before your organization used HamComms can be added by hand. On someone’s
          Operators page, under <strong>History</strong>, choose <strong>Add a past event</strong>{' '}
          and enter the Event name, Event date, and optionally the Station and Notes (for example,
          where the record came from), then <strong>Add to history</strong>. The event doesn’t need
          to exist in HamComms. These entries are marked “Added by an Administrator” and can be
          removed again.
        </p>
        <p>
          Operators can add events they worked outside HamComms themselves, with{' '}
          <strong>Add an event worked elsewhere</strong> on My history; these are marked
          “Self-reported”, and they can remove them. When an old event is removed under the
          retention policy, everyone who worked it keeps a short entry with its name, type, date,
          region and station.
        </p>
      </>
    ),
  },
  {
    id: 'invitations',
    title: 'Invitations',
    content: (
      <>
        <p>
          Nobody can sign up on their own; everyone joins by invitation from the{' '}
          <strong>Invitations</strong> page, or by asking for one (see{' '}
          <a href="#requests-to-join">Requests to join</a>).
        </p>
        <h3>Who can invite</h3>
        <ul>
          <li>
            <strong>Any Operator</strong> can invite Operators once their account is 14 days old, up
            to 10 people a week (both set in <a href="#settings">Settings</a>). Operators who don’t
            run events find the page as <strong>Invite people</strong> in the side navigation, or on{' '}
            <strong>Home</strong>. An invitation counts as vouching: the inviter is recorded as who
            approved the new member.
          </li>
          <li>
            <strong>Administrators</strong> invite Operators and Administrators, without a limit.
          </li>
          <li>
            <strong>Event managers</strong> invite Event Organizers for their events.
          </li>
          <li>
            <strong>Group Managers</strong> can invite people who aren’t members yet from the
            group’s page, by email; accepting also joins them to the group (see{' '}
            <a href="#groups">Groups</a>).
          </li>
        </ul>
        <h3>Sending invitations</h3>
        <ol>
          <li>
            Under <strong>Email addresses</strong>, enter one or more addresses, separated by commas
            or new lines. Everyone in one batch gets the same role.
          </li>
          <li>
            Choose the <strong>Role</strong>: Operator or Administrator (Administrators only), or
            Event Organizer (for the events you manage).
          </li>
          <li>
            For an Event Organizer, tick the <strong>Events they can see</strong> (at least one).
          </li>
          <li>
            Choose <strong>Send invitations</strong>.
          </li>
        </ol>
        <p>
          Each person gets an email with a link that works once. An address that already has an
          account, or an open invitation, is refused. Event Coordinators aren’t invited as such:
          invite them as Operators, then appoint them on the event’s Overview.
        </p>
        <p>
          Event Administrators and Event Coordinators use this page to invite Event Organizers for
          the events they manage; Administrators too, but only for events they manage. They see only
          the invitations they sent.
        </p>
        <h3>Following up</h3>
        <p>
          The list shows each invitation’s role, events, status (pending, accepted, expired or
          revoked) and expiry date.
        </p>
        <ul>
          <li>
            <strong>Resend</strong> emails a new link with a fresh expiry date; the old link stops
            working.
          </li>
          <li>
            <strong>Revoke</strong> stops the link working.
          </li>
          <li>
            Unused invitations expire after the number of days set in{' '}
            <a href="#settings">Settings</a> (7 unless you change it). Resend an expired one to try
            again.
          </li>
        </ul>
        <h3>Accepting an invitation</h3>
        <p>The link opens two screens:</p>
        <ol>
          <li>
            <strong>Step 1 of 2: Choose a password</strong>: type the email address the invitation
            was sent to (the screen shows it), then choose and confirm a password of at least 12
            characters. Typing the email lets password managers save it as the sign-in name; a
            different address is refused. The terms of use are shown below, and must be accepted;
            the version accepted is recorded.
          </li>
          <li>
            <strong>Step 2 of 2: Your details</strong>: full name. Operators and Administrators also
            enter their callsign and mobile phone, choose a T-shirt size (required), and decide
            whether to share their phone and email with their event team. Then{' '}
            <strong>Create account</strong>.
          </li>
        </ol>
        <h3>Linking Event Organizers to more events</h3>
        <p>
          On an event’s Overview, <strong>Event Organizer logins</strong> lists the Event Organizer
          accounts that can see the event. <strong>Link an existing login</strong> and{' '}
          <strong>Link login</strong> add an existing Event Organizer;{' '}
          <strong>Invite a new Event Organizer</strong> opens the Invitations page.
        </p>
      </>
    ),
  },
  {
    id: 'import-people',
    title: 'Importing people',
    content: (
      <>
        <p>
          <strong>Administration › Import people</strong> invites many people at once from a CSV
          file, for example a club’s roster. The file’s first row names the columns:{' '}
          <strong>Name</strong>, <strong>Email</strong> and, if you have them,{' '}
          <strong>Callsign</strong>, in any order. Up to 500 people a file, 1 MB at most.
        </p>
        <ol>
          <li>
            Choose the file, and optionally a <strong>Group to join</strong>: each person joins it
            when they accept.
          </li>
          <li>
            <strong>Check the file</strong> lists every row and what will happen to it: invited, or
            skipped because the person already has an account or an open invitation, is listed
            twice, or the row needs fixing (for example a missing name or a mistyped address).
          </li>
          <li>
            <strong>Send</strong> sends each person an Operator invitation, approved by you. Their
            name and callsign are filled in when they accept; a callsign a member already has isn’t
            offered. Each invitation is recorded in the audit log.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: 'requests-to-join',
    title: 'Requests to join',
    content: (
      <>
        <p>
          People without an account choose <strong>request an invitation</strong> on the sign-in
          page and give their name, callsign, email, the country of their licence, and optionally
          the callsign of a member who knows them. They confirm their email address from a link
          (valid 7 days) before anything else happens. The page never says whether an address
          already has an account; the email tells them what to do instead.
        </p>
        <h3>How a request is decided</h3>
        <ol>
          <li>
            <strong>Licence check</strong>: for U.S. licences, HamComms looks the callsign up at
            callook.info (which republishes the FCC’s licence data). An active licence whose name
            matches (family name, and the given name or its initial) is approved at once, and the
            invitation sent. When callook.info can’t answer, the request moves on to vouching or
            review. This can be turned off in <a href="#settings">Settings</a>.
          </li>
          <li>
            <strong>Vouching</strong>: otherwise, if they named a member, that member is emailed and
            answers on the <strong>Vouch</strong> page (a notice appears on Home). Vouching sends
            the invitation; declining, not answering in time (7 days), or an account under 14 days
            old sends the request to review.
          </li>
          <li>
            <strong>Review</strong>: everything else, including a callsign that already belongs to a
            member, goes to <strong>Administration › Requests to join</strong>, and Administrators
            are emailed.
          </li>
        </ol>
        <h3>Reviewing requests</h3>
        <p>
          Each request shows what the licence check found (and the name on the licence), the named
          voucher’s answer, and any note. <strong>Approve and invite</strong> sends the invitation.{' '}
          <strong>Decline…</strong> asks for an optional reason, which is emailed to them; they can
          ask again after the waiting period in Settings (30 days to start with). A request whose
          callsign a member already has can’t be approved until that’s sorted out. Tick{' '}
          <strong>Include requests still being checked, and decided ones</strong> to see the rest.
        </p>
        <p>
          Each account records how it was approved: licence check, vouched for, invited, or by an
          Administrator. Request details are deleted 90 days after the decision. The{' '}
          <a href="#audit-log">audit log</a> keeps every step: each licence lookup (the callook.info
          address called and its answer), the voucher’s answer, and why a request went to review.
        </p>
      </>
    ),
  },
  {
    id: 'users',
    title: 'Users',
    content: (
      <>
        <p>
          The <strong>Users</strong> page lists everyone with an account: callsign, name, role,
          status (Active or Deactivated, and whether two-step sign-in is on) and last sign-in. New
          people join by <a href="#invitations">invitation</a>. Each row has these actions:
        </p>
        <ul>
          <li>
            <strong>Make admin</strong> or <strong>Remove admin</strong>: gives or takes away the
            Administrator role. Only operator accounts can be Administrators, not Event Organizer
            accounts.
          </li>
          <li>
            <strong>Remove Event Admin</strong>: takes away the Event Administrator role. Give a
            reason when asked; it is emailed to them. Events they owned become read-only until you
            transfer them (see <a href="#event-admins">Event Administrators</a>). Members become
            Event Administrators themselves, from their Profile, but not after you’ve removed the
            role: <strong>Allow Event Admin</strong> lets them upgrade again (they accept the
            agreement themselves).
          </li>
          <li>
            <strong>Deactivate</strong>: signs the person out and stops them signing in until you{' '}
            <strong>Reactivate</strong> them. They stay in the lists.
          </li>
          <li>
            <strong>Reset two-step</strong>: removes the person’s authenticator app, security keys
            and recovery codes, for someone who has lost all of them, signs them out everywhere and
            emails them. Do this only when you’re sure it’s them. They can set it up again on their
            Profile.
          </li>
          <li>
            <strong>Archive</strong>: signs the person out, stops them signing in and takes them out
            of operator lists, while keeping their history and reports. See{' '}
            <a href="#archive">Archive</a>.
          </li>
        </ul>
        <p>
          HamComms always keeps at least one active Administrator: it won’t let you remove the role
          from, deactivate or archive the last one. You can’t archive your own account.
        </p>
        <p>
          To change someone’s profile or sign-in email, use the <a href="#operators">Operators</a>{' '}
          page.
        </p>
      </>
    ),
  },
  {
    id: 'operators',
    title: 'Operators',
    content: (
      <>
        <p>
          The <strong>Operators</strong> page is the directory: callsign, name, contact details,
          T-shirt size and gear. Administrators see everyone and can edit profiles; Event
          Administrators and Coordinators see, read-only, the operators who asked to work or work
          the events they manage.
        </p>
        <ul>
          <li>
            <strong>Search</strong> finds people by name, callsign (including earlier callsigns) or
            email.
          </li>
          <li>
            <strong>Has gear</strong> shows only people who listed gear in a chosen category, for
            example to find who owns a generator or a mobile radio.
          </li>
        </ul>
        <h3>Someone’s page</h3>
        <p>Selecting a person opens their page, where you can:</p>
        <ul>
          <li>
            Edit their profile, the same fields they see on their own Profile, and choose{' '}
            <strong>Save profile</strong>.
          </li>
          <li>
            Change their <strong>Email (sign-in)</strong>. This takes effect at once, with no
            confirmation link, so it’s the way to help someone who can no longer read their old
            address. Make sure the new address is right.
          </li>
          <li>See their gear.</li>
          <li>
            See their <strong>Callsign history</strong> (Administrators): each change, who made it,
            and the licence check of the new callsign (match, name doesn’t match, no licence found,
            or not checked when their license class isn’t a U.S. one). The check never undoes a
            change; follow up with the member if something looks wrong. A change you make here is
            emailed to them too.
          </li>
          <li>
            See their <strong>History</strong>, and add or remove events worked before HamComms (see{' '}
            <a href="#history">Participation history</a>).
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'clubs',
    title: 'Club applications',
    content: (
      <>
        <p>
          <strong>Administration › Club applications</strong> lists applications to become a
          verified club, or to change a club’s name or callsign. Administrators are emailed when one
          arrives.
        </p>
        <ol>
          <li>
            Open the application and find the club’s contact details from an{' '}
            <strong>independent public source</strong>, such as the club’s own website or a national
            association’s club listing, not only those in the application.
          </li>
          <li>
            Contact the club’s representative. To help, enter the club’s address under{' '}
            <strong>Ask the club</strong>: HamComms emails a link they use to confirm or deny, and
            records the answer.
          </li>
          <li>
            Under <strong>Approve</strong>, record how you confirmed it and where the contact
            details came from, then approve. Or <strong>Decline</strong> with a reason, which is
            emailed to the applicant.
          </li>
        </ol>
        <p>
          On a club’s page, Administrators can also <strong>Remove club status</strong> (for example
          when the club withdraws its support), and <strong>Suspend</strong> or{' '}
          <strong>Delete</strong> any group. A group that owns events can be deleted only after they
          are transferred or archived; events limited to it become Invite only.
        </p>
      </>
    ),
  },
  {
    id: 'event-types',
    title: 'Event types',
    content: (
      <>
        <p>
          <strong>Administration › Event types</strong> lists the kinds of event Event
          Administrators choose from: foot race, bicycle ride, parade, emergency exercise and so on.
          Add one under <strong>New event type</strong>; rename one by editing its name; move one
          with the arrows; <strong>Retire</strong> one to stop it being chosen for new events
          (events that already have it keep it), and <strong>Restore</strong> it later.
        </p>
      </>
    ),
  },
  {
    id: 'gear-categories',
    title: 'Gear categories',
    content: (
      <>
        <p>
          Gear categories are the kinds of gear operators list on their Gear page and stations can
          require, such as radios, antennas, batteries or canopies. They are managed on the{' '}
          <strong>Gear categories</strong> page.
        </p>
        <ul>
          <li>
            To add a category, enter a <strong>New category</strong> name, switch on{' '}
            <strong>Radio</strong> if it’s a kind of radio, and choose <strong>Add category</strong>
            .
          </li>
          <li>
            To rename a category, edit its <strong>Name</strong>; the change is saved when you leave
            the field.
          </li>
          <li>
            <strong>Icon</strong>: choose the small picture shown next to the category, or No icon.
          </li>
          <li>The ▲ and ▼ buttons change the order categories are listed in.</li>
          <li>
            <strong>Retire</strong> a category you no longer use. It stays on existing gear but
            can’t be chosen for new items. <strong>Restore</strong> brings it back.
          </li>
        </ul>
        <h3>Radio categories</h3>
        <p>
          Gear in a category marked <strong>Radio</strong> also records bands (chosen from a list,
          with a box for anything else), modes and power output. These details don’t apply to other
          gear such as batteries or canopies.
        </p>
      </>
    ),
  },
  {
    id: 'archive',
    title: 'Archive',
    content: (
      <>
        <p>
          Archiving tidies away old events, accounts and reports. Archived things disappear from
          everyday lists but are kept in full, and can be unarchived at any time. Nothing is ever
          archived, removed or closed automatically; it’s always done by a person (see{' '}
          <a href="#retention">Retention</a> for removing old events for good).
        </p>
        <h3>What can be archived</h3>
        <ul>
          <li>
            <strong>Events</strong>: by the event’s Event Administrator, from its Overview (
            <strong>Archive event</strong>; they unarchive it from there too, finding it under
            Archived on My Events), or several at once on the <strong>Archive</strong> page: Event
            Administrators see their own events there (on the Manage page), Administrators
            everything. There, <strong>Archive events</strong> lists events not yet archived; enter
            a date in <strong>Completed events that ended before</strong> to list only those, tick
            them (or <strong>Select all listed</strong>) and choose{' '}
            <strong>Archive selected</strong>. A event’s stations, requests, assignments and reports
            go with it and become read-only. Its Event Administrator and the Administrators can
            still open an archived event; nobody else can.
          </li>
          <li>
            <strong>Accounts</strong>: from the <a href="#users">Users</a> page. The person is
            signed out, can’t sign in and leaves operator lists; their history and reports are kept.
          </li>
          <li>
            <strong>Reports</strong>: with <strong>Archive report</strong> on the report.
          </li>
        </ul>
        <p>Participation history is kept whatever is archived.</p>
        <h3>Finding and restoring</h3>
        <p>
          The lower part of the Archive page lists archived records. Choose <strong>Events</strong>,{' '}
          <strong>People</strong> (Administrators only) or <strong>Reports</strong>, search or
          filter by date, and choose <strong>Unarchive</strong>. An unarchived event returns exactly
          as it was. An event can also be unarchived from its Overview.
        </p>
      </>
    ),
  },
  {
    id: 'usage',
    title: 'Usage',
    content: (
      <>
        <p>
          <strong>Administration › Usage</strong> shows how much of the hosting plans HamComms uses,
          each figure against its limit, so you can move to a larger plan (or free space) before a
          limit is reached:
        </p>
        <ul>
          <li>
            <strong>Database</strong>: the whole database, against the database plan’s disk.
          </li>
          <li>
            <strong>File storage</strong>: uploaded files plus backups, against the storage limit.
          </li>
          <li>
            <strong>Emails sent this month</strong>: against your email provider’s monthly limit, if
            you enter one.
          </li>
          <li>
            <strong>R2 figures</strong>, if the server has a read-only Cloudflare analytics token:
            storage and Class A and B operations this month, as Cloudflare counts them.
          </li>
        </ul>
        <p>
          <strong>Cloudflare R2 cost this month (estimate)</strong> works out what R2 will charge:
          the storage past the free allowance at the price per GB-month, and Class A and Class B
          operations past their free millions at their price per million, with a total in US
          dollars. With the Cloudflare analytics token it uses Cloudflare’s own figures; without it,
          storage is what HamComms measures itself (uploads, backups and the map file) and
          operations show as not measured. The prices and free allowances are server settings, set
          to Cloudflare’s current prices; whoever runs the server changes them if Cloudflare does.
          It’s an estimate: the bill is Cloudflare’s.
        </p>
        <p>
          Each figure has a meter; past the warning level (80% unless you change it) it turns red,
          and Administrators are emailed once that month. The monthly summary email includes the
          figures too. Set the limits and the warning level in <a href="#settings">Settings</a>.
          CPU, memory and bandwidth stay in the hosting provider’s dashboard: HamComms holds no key
          that could read them, because such keys can also change or delete the hosting.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'Retention',
    content: (
      <>
        <p>
          HamComms keeps data only as long as the privacy policy says. The periods are in{' '}
          <a href="#settings">Settings</a>: completed and cancelled events are due for archiving 12
          months after they end and for removal 5 years after; accounts not signed in to for 3 years
          are due for closing; audit entries are kept 3 years. The <strong>Retention</strong> page
          (Administration) lists what is due. Nothing happens until an Administrator chooses it.
        </p>
        <ul>
          <li>
            <strong>Events due for archiving</strong>: tick them and choose <strong>Archive</strong>
            .
          </li>
          <li>
            <strong>Archived events due for removal</strong>: removal deletes the event and
            everything in it, including its files, for good; operators who worked it keep a short
            history entry. Each event’s Event Administrators are emailed a notice first (each night,
            or with <strong>Send notices now</strong>), so they can download its data; an event can
            be removed once the notice is 30 days old (or at once if it has no Event Administrator).{' '}
            <strong>Keep for reference…</strong> exempts an event, with a reason, until you choose{' '}
            <strong>Stop keeping</strong>.
          </li>
          <li>
            <strong>Accounts due for closing</strong>: the member is emailed a notice; if they sign
            in, the account stays open. After 30 days without signing in it can be closed. An
            account that is the only Administrator, or a group’s only Group Manager, can’t be closed
            until that is sorted out.
          </li>
        </ul>
        <p>
          Administrators get a summary email on the first of each month when anything is due.
          Removed data stays in backups until they expire.
        </p>
      </>
    ),
  },
  {
    id: 'member-reports',
    title: 'Reports from members',
    content: (
      <>
        <p>
          Any member can report an event, group or member to the Administrators, for example misuse
          of contact details: from an event’s Overview or a group’s page (
          <strong>Report this …</strong>), or from their profile (<strong>Report a member</strong>,
          by callsign). Administrators are emailed.
        </p>
        <p>
          <strong>Reports from members</strong> (Administration) lists open reports, newest first,
          with what was reported and by whom. Look into each one, enter{' '}
          <strong>What was done</strong> and choose <strong>Mark dealt with</strong>. Tick{' '}
          <strong>Include reports already dealt with</strong> to see the rest. Only Administrators
          see reports.
        </p>
      </>
    ),
  },
  {
    id: 'audit-log',
    title: 'Audit log',
    content: (
      <>
        <p>
          The <strong>Audit log</strong> records every change to events, stations, assignments,
          invitations, accounts, reports and settings, as well as attendance and history entries,
          newest first. Each entry shows when the change was made, who made it, what was changed and
          the changed fields, with old and new values.
        </p>
        <p>
          Administrators see all of it. Event Administrators see the entries for the events and
          groups they run (on the Manage page). Narrow it with <strong>What</strong>,{' '}
          <strong>Action</strong>, <strong>From</strong> and <strong>Until</strong>. Removals and
          closings record only the name and counts. Entries are kept for the period in Settings (3
          years to start with), then removed by whoever runs the server with the{' '}
          <code>purge-audit</code> command, or a monthly job where it’s set up.
        </p>
        <p>
          Nobody can change or delete entries, not even Administrators. The person’s name is
          recorded as it was at the time, so entries stay readable if an account changes later.
          Passwords and other secrets are never recorded.
        </p>
      </>
    ),
  },
  {
    id: 'agreement',
    title: 'The Event Administrator agreement',
    content: (
      <>
        <p>
          Members accept the Event Administrator agreement before they become Event Administrators.
          It covers how they handle volunteers’ contact details and how they treat volunteers.{' '}
          <strong>Administration › Agreement</strong> shows the current version, who published each
          version and how many members accepted it.
        </p>
        <p>
          To change it, choose <strong>Write a new version</strong>, edit the text and choose{' '}
          <strong>Publish new version</strong>. Earlier versions are kept. Every Event Administrator
          must then accept the new version before using their rights again, so publish only real
          changes.
        </p>
        <h3>Terms of use and privacy policy</h3>
        <p>
          <strong>Administration › Terms of use</strong> works the same way for the terms everyone
          accepts when they accept their invitation. When you publish a new version, every member is
          asked to accept it the next time they use HamComms, and can’t make changes until they do.{' '}
          <strong>Administration › Privacy policy</strong> keeps the privacy policy the same way.
          Both are readable by anyone at <code>/terms</code> and <code>/privacy</code>, linked from
          the public pages and each member’s profile.
        </p>
      </>
    ),
  },
  {
    id: 'settings',
    title: 'Settings',
    content: (
      <>
        <p>
          The <strong>Settings</strong> page holds settings for the whole organization, and its
          heading shows the version of HamComms the server runs. Choose{' '}
          <strong>Save settings</strong> after changing any of these:
        </p>
        <ul>
          <li>
            <strong>Organization name</strong>.
          </li>
          <li>
            <strong>Default time zone for new events</strong>: each event still has its own time
            zone.
          </li>
          <li>
            <strong>T-shirt sizes</strong>: separated by commas, smallest first. Operators choose
            from these.
          </li>
          <li>
            <strong>Invitations expire after (days)</strong>: 1 to 90; 7 to start with.
          </li>
          <li>
            <strong>Sign out after inactivity (minutes)</strong>: 5 to 1,440; 30 to start with.
          </li>
          <li>
            <strong>Reports can be edited for (days)</strong>: 1 to 365; 14 to start with. Counted
            from when each report was first submitted.
          </li>
          <li>
            <strong>Event invitations to new people (per week)</strong>: how many people who aren’t
            members yet each event manager can invite to events in a week; 50 to start with.
          </li>
          <li>
            <strong>Account age before inviting new people (days)</strong>: 14 to start with, so a
            brand-new account can’t invite strangers. It also applies to vouching.
          </li>
        </ul>
        <h3>Requests to join</h3>
        <ul>
          <li>
            <strong>Approve U.S. licensees by the licence check</strong>: on to start with.
          </li>
          <li>
            <strong>Member invitations (per week)</strong>: how many people each Operator can invite
            to HamComms in a week; 10 to start with.
          </li>
          <li>
            <strong>Days a voucher has to answer</strong>: 7 to start with; then the request goes to
            review.
          </li>
          <li>
            <strong>Wait before asking again after a decline (days)</strong>: 30 to start with.
          </li>
          <li>
            <strong>Keep decided requests for (days)</strong>: 90 to start with; then their details
            are deleted.
          </li>
        </ul>
        <h3>Data retention</h3>
        <p>
          How long data is kept, as published in the privacy policy: archive completed and cancelled
          events after 12 months, remove archived events after 5 years, close accounts not signed in
          to for 3 years, keep audit entries 3 years, and give 30 days’ notice before removing or
          closing. These only decide what the <a href="#retention">Retention</a> page lists.
        </p>
        <h3>Usage limits</h3>
        <p>
          The hosting plans’ limits for the <a href="#usage">Usage</a> page: database disk, file
          storage (uploads and backups), emails per month (empty for none), R2 Class A and B
          operations per month, and the warning level.
        </p>
        <h3>Donations</h3>
        <p>
          <strong>PayPal donation link</strong>: the address of your PayPal donation page (it must
          be on paypal.com or paypal.me). When it’s set, the public <strong>About</strong> page
          shows a <strong>Donate with PayPal</strong> button that opens PayPal in a new tab;
          HamComms never handles the payment. Leave it empty for no button.
        </p>
        <h3>Logo</h3>
        <p>
          Upload a PNG, JPEG or WebP image, up to 1 MB. It’s shown in the page header and on the
          sign-in page. <strong>Remove logo</strong> takes it away.
        </p>
        <h3>Data exports</h3>
        <p>
          This page also has the organization-wide CSV downloads (see <a href="#exports">Exports</a>
          ).
        </p>
        <p>Email (SMTP) settings aren’t here; whoever looks after the server sets them.</p>
      </>
    ),
  },
  {
    id: 'role-preview',
    title: 'Role preview',
    content: (
      <>
        <p>
          <strong>Role preview</strong> shows HamComms as an Operator, Event Coordinator, Event
          Organizer, Event Administrator or another Administrator sees it. Use it to check what
          people can see, or to help someone who is stuck.
        </p>
        <h3>Starting a preview</h3>
        <ol>
          <li>
            Choose the <strong>Role</strong>.
          </li>
          <li>
            Choose the <strong>Data</strong>:
            <ul>
              <li>
                <strong>Live data</strong>: the real events and people, through your own account
                with only that role’s rights. For an Event Coordinator or Event Organizer, also
                choose the <strong>Event</strong>. An Event Administrator preview runs the events
                you own, if any.
              </li>
              <li>
                <strong>Sample data</strong>: made-up people and events, so you can look at anything
                without touching real records.
              </li>
            </ul>
          </li>
          <li>
            Choose <strong>Start preview</strong>.
          </li>
        </ol>
        <p>
          The Administrator role can be previewed only with sample data, since with live data it
          would simply be your own view.
        </p>
        <h3>While previewing</h3>
        <p>
          A preview is read-only: nothing can be changed until you end it. A banner on every page
          shows the role, the data and “read-only”. <strong>Change preview</strong> picks another
          role, and <strong>End preview</strong> returns you to your own view.
        </p>
      </>
    ),
  },
  {
    id: 'exports',
    title: 'Exports',
    content: (
      <>
        <p>HamComms can download data as CSV files, which open in any spreadsheet program.</p>
        <h3>Organization-wide (Administrators)</h3>
        <p>
          On the <strong>Settings</strong> page, under <strong>Data exports</strong>:
        </p>
        <ul>
          <li>
            <strong>Operators CSV</strong>: each person’s name, callsign, email, mobile phone,
            license class and account status.
          </li>
          <li>
            <strong>Events CSV</strong>: every event.
          </li>
          <li>
            <strong>Assignments CSV</strong>: every shift in every event, with station, hours and
            attendance.
          </li>
        </ul>
        <p>These include archived records.</p>
        <h3>One event’s schedule</h3>
        <p>
          On an event’s <strong>Schedule</strong> page, <strong>Download CSV</strong> downloads that
          event’s schedule. Anyone who can see the schedule can download it, and contact details
          follow the usual sharing rules (see <a href="#schedule">Schedule, printing and export</a>
          ).
        </p>
        <p>The files hold personal details, so store and share them with care.</p>
      </>
    ),
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    content: (
      <>
        <table>
          <thead>
            <tr>
              <th scope="col">Situation</th>
              <th scope="col">What to do</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Someone forgot their password</td>
              <td>
                They use <strong>Forgot your password?</strong> on the sign-in page. The reset link
                works once, for one hour.
              </td>
            </tr>
            <tr>
              <td>Someone is locked out after wrong passwords or codes</td>
              <td>The lock lifts by itself after 15 minutes.</td>
            </tr>
            <tr>
              <td>Someone lost their authenticator app or security key</td>
              <td>
                If they have another method or a recovery code, they sign in with that and remove
                the lost one on their Profile. Otherwise, use <strong>Reset two-step</strong> on{' '}
                <a href="#users">Users</a>.
              </td>
            </tr>
            <tr>
              <td>Someone can no longer read their sign-in email</td>
              <td>
                Change it for them on their <a href="#operators">Operators</a> page. They can’t
                confirm a link sent to an address they can’t read.
              </td>
            </tr>
            <tr>
              <td>An invitation email didn’t arrive, or the link has expired</td>
              <td>
                Check the address, then <strong>Resend</strong> it from{' '}
                <a href="#invitations">Invitations</a>. The old link stops working.
              </td>
            </tr>
            <tr>
              <td>An Administrator suddenly has only Operator rights</td>
              <td>
                Two-step sign-in is required for Administrators and they haven’t set it up. They set
                it up on their Profile.
              </td>
            </tr>
            <tr>
              <td>Operators can’t find the Request to work button</td>
              <td>
                The event must be <strong>Open for requests</strong>. Check its status under Edit
                details.
              </td>
            </tr>
            <tr>
              <td>An operator can’t change their request</td>
              <td>
                Requests can’t be changed once the event has started (its first station has opened)
                or if it’s cancelled.
              </td>
            </tr>
            <tr>
              <td>Assigning asks “Assign anyway?” because the station is full</td>
              <td>
                The station already has as many people on duty as its slots during some of those
                hours. Confirm to overstaff it, or shorten the hours, move someone, or raise the
                Operator slots instead.
              </td>
            </tr>
            <tr>
              <td>A station’s Operator slots can’t be lowered</td>
              <td>
                More people are on duty there at once than the new number. Remove or move some, or
                change their hours, then lower the slots.
              </td>
            </tr>
            <tr>
              <td>An event shows “This event is read-only”</td>
              <td>
                It’s archived. Unarchive it from its Overview or the <a href="#archive">Archive</a>{' '}
                page.
              </td>
            </tr>
            <tr>
              <td>Someone’s events are missing from their history</td>
              <td>
                Mark the event <strong>Completed</strong>, and check they weren’t marked a no-show
                on the Team page.
              </td>
            </tr>
            <tr>
              <td>An email says “HamComms backup failed”</td>
              <td>Tell whoever looks after the server.</td>
            </tr>
            <tr>
              <td>The site is down</td>
              <td>Contact whoever looks after the server.</td>
            </tr>
            <tr>
              <td>A page shows “Something went wrong”</td>
              <td>
                Reload. If it keeps happening, note what you were doing; the error is recorded for
                whoever looks after the server.
              </td>
            </tr>
          </tbody>
        </table>
      </>
    ),
  },
];
