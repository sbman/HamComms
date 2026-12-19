import { zodResolver } from '@hookform/resolvers/zod';
import {
  eventContactSchema,
  type OperatorSummary,
  type EventContact,
  type EventDetail,
} from '@hamcomms/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import {
  Button,
  CallsignInput,
  DisplayField,
  FormMessage,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useEventChange } from '../../lib/events.ts';
import { PersonLine, Section } from './event-parts.tsx';

const smallKey =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'The change could not be saved.';

interface OrganizerAccount {
  id: string;
  fullName: string;
  email: string;
}

/** Event Organizer accounts that can be linked (FR-3.11); only event managers may ask. */
function useOrganizerAccounts(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['event', eventId, 'organizer-accounts'],
    enabled,
    queryFn: async ({ signal }) =>
      (
        await api<{ accounts: OrganizerAccount[] }>(
          `/api/v1/events/${eventId}/organizer-accounts`,
          {
            signal,
          },
        )
      ).accounts,
  });
}

type ContactInput = z.output<typeof eventContactSchema>;
type ContactFormInput = z.input<typeof eventContactSchema>;

function ContactForm({
  event,
  contact,
  onDone,
}: {
  event: EventDetail;
  contact?: EventContact;
  onDone: () => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const accounts = useOrganizerAccounts(event.id, event.permissions.linkOrganizers);
  const save = useEventChange(event.id, (input: ContactInput) =>
    contact
      ? api(`/api/v1/events/${event.id}/contacts/${contact.id}`, { method: 'PUT', body: input })
      : api(`/api/v1/events/${event.id}/contacts`, { method: 'POST', body: input }),
  );
  const form = useForm<ContactFormInput, unknown, ContactInput>({
    resolver: zodResolver(eventContactSchema),
    defaultValues: {
      name: contact?.name ?? '',
      phone: contact?.phone ?? '',
      email: contact?.email ?? '',
      notes: contact?.notes ?? '',
      userId: contact?.userId ?? null,
    },
  });
  const { errors, isSubmitting } = form.formState;

  return (
    <Panel variant="item" as="div">
      <form
        noValidate
        aria-label={contact ? `Edit ${contact.name}` : 'Add contact'}
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(async (values) => {
          setMessage(null);
          try {
            await save.mutateAsync(values);
            onDone();
          } catch (error) {
            setMessage(applyServerErrors(error, form.setError));
          }
        })}
      >
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <DisplayField label="Name" error={errors.name?.message} {...form.register('name')} />
        <DisplayField
          label="Phone (optional)"
          type="tel"
          error={errors.phone?.message}
          {...form.register('phone')}
        />
        <DisplayField
          label="Email (optional)"
          type="email"
          error={errors.email?.message}
          {...form.register('email')}
        />
        <DisplayField
          label="Notes (optional)"
          hint="E.g. their role: event director, medical lead."
          error={errors.notes?.message}
          {...form.register('notes')}
        />
        {event.permissions.linkOrganizers && (
          <Select
            label="Event Organizer account (optional)"
            hint="Link the contact to their HamComms login, if they have one."
            error={errors.userId?.message}
            options={[
              { value: '', label: 'Not linked' },
              ...(accounts.data ?? []).map((a) => ({
                value: a.id,
                label: `${a.fullName} (${a.email})`,
              })),
            ]}
            {...form.register('userId', { setValueAs: (v: string | null) => v || null })}
          />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {contact ? 'Save contact' : 'Add contact'}
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/** People at the organization putting on the event (FR-4.5). */
export function ContactsSection({ event }: { event: EventDetail }) {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remove = useEventChange(event.id, (id: string) =>
    api(`/api/v1/events/${event.id}/contacts/${id}`, { method: 'DELETE' }),
  );

  return (
    <Section
      title="Event organizer contacts"
      action={
        event.permissions.manage &&
        editing === null && (
          <Button variant="secondary" onClick={() => setEditing('new')}>
            Add contact
          </Button>
        )
      }
    >
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {editing === 'new' && <ContactForm event={event} onDone={() => setEditing(null)} />}
      {event.contacts.length === 0 && editing !== 'new' ? (
        <p className="text-text-soft">No contacts yet.</p>
      ) : (
        <ul aria-label="Event organizer contacts" className="flex flex-col gap-2">
          {event.contacts.map((contact) =>
            editing === contact.id ? (
              <li key={contact.id}>
                <ContactForm event={event} contact={contact} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <Panel variant="item" as="li" key={contact.id}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{contact.name}</p>
                    {contact.notes && <p className="label-caps">{contact.notes}</p>}
                    <p className="text-sm text-text-soft">
                      {contact.phone && (
                        <a
                          className="focus-ring inline-flex min-h-6 items-center underline"
                          href={`tel:${contact.phone}`}
                        >
                          {contact.phone}
                        </a>
                      )}
                      {contact.phone && contact.email && ' · '}
                      {contact.email && (
                        <a
                          className="focus-ring inline-flex min-h-6 items-center underline"
                          href={`mailto:${contact.email}`}
                        >
                          {contact.email}
                        </a>
                      )}
                    </p>
                  </div>
                  {event.permissions.manage && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={`${smallKey} border-line text-text`}
                        onClick={() => setEditing(contact.id)}
                      >
                        Edit <span className="sr-only">{contact.name}</span>
                      </button>
                      <button
                        type="button"
                        className={`${smallKey} border-alert text-alert`}
                        onClick={() => {
                          setError(null);
                          if (window.confirm(`Remove ${contact.name} from the contacts?`))
                            remove.mutate(contact.id, { onError: (e) => setError(errorText(e)) });
                        }}
                      >
                        Remove <span className="sr-only">{contact.name}</span>
                      </button>
                    </div>
                  )}
                </div>
              </Panel>
            ),
          )}
        </ul>
      )}
    </Section>
  );
}

/** Event Coordinators (FR-1.5): Administrators appoint and remove them; FR-1.12 notice. */
export function CoordinatorsSection({ event }: { event: EventDetail }) {
  // Archived events are read-only (FR-15.6).
  const admin = event.permissions.administer && !event.archived;
  const [chosen, setChosen] = useState('');
  const [callsign, setCallsign] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const operators = useQuery({
    queryKey: ['operators', 'all'],
    enabled: admin,
    queryFn: async ({ signal }) =>
      (await api<{ operators: OperatorSummary[] }>('/api/v1/operators', { signal })).operators,
  });
  const appoint = useEventChange(event.id, (userId: string) =>
    api(`/api/v1/events/${event.id}/coordinators/${userId}`, { method: 'PUT' }),
  );
  const appointByCallsign = useEventChange(event.id, (sign: string) =>
    api<{ fullName: string }>(`/api/v1/events/${event.id}/coordinators`, {
      method: 'POST',
      body: { callsign: sign },
    }),
  );
  const remove = useEventChange(event.id, (userId: string) =>
    api(`/api/v1/events/${event.id}/coordinators/${userId}`, { method: 'DELETE' }),
  );
  const current = new Set(event.coordinators.map((c) => c.id));
  const candidates = (operators.data ?? []).filter((o) => o.active && !current.has(o.id));

  return (
    <Section title="Event Coordinators">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {event.coordinators.length === 0 ? (
        <p className="text-text-soft">No Event Coordinator yet.</p>
      ) : (
        <ul aria-label="Event Coordinators" className="flex flex-col gap-2">
          {event.coordinators.map((person) => (
            <Panel variant="item" as="li" key={person.id}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <PersonLine person={person} />
                </div>
                {admin && (
                  <button
                    type="button"
                    className={`${smallKey} border-alert text-alert`}
                    onClick={() => {
                      setMessage(null);
                      if (window.confirm(`Remove ${person.fullName} as an Event Coordinator?`))
                        remove.mutate(person.id, {
                          onError: (e) => setMessage({ tone: 'error', text: errorText(e) }),
                        });
                    }}
                  >
                    Remove <span className="sr-only">{person.fullName}</span>
                  </button>
                )}
              </div>
            </Panel>
          ))}
        </ul>
      )}
      {admin && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            setMessage(null);
            appoint.mutate(chosen, {
              onSuccess: () => {
                setChosen('');
                setMessage({ tone: 'success', text: 'Event Coordinator added and emailed.' });
              },
              onError: (e) => setMessage({ tone: 'error', text: errorText(e) }),
            });
          }}
        >
          <Select
            label="Add an Event Coordinator"
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            hint="Operators involved in your events. Their name, callsign, email and mobile phone will be visible to this event’s Event Organizers; we’ll email them to let them know."
            options={[
              { value: '', label: 'Choose an operator' },
              ...candidates.map((o) => ({
                value: o.id,
                label: o.callsign ? `${o.callsign} – ${o.fullName}` : o.fullName,
              })),
            ]}
          />
          <div>
            <Button type="submit" variant="secondary" disabled={!chosen || appoint.isPending}>
              Add coordinator
            </Button>
          </div>
        </form>
      )}
      {admin && (
        <form
          aria-label="Add a Coordinator by callsign"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!callsign.trim()) return;
            setMessage(null);
            appointByCallsign.mutate(callsign, {
              onSuccess: (added) => {
                setCallsign('');
                const { fullName } = added as { fullName: string };
                setMessage({ tone: 'success', text: `${fullName} added and emailed.` });
              },
              onError: (err) => setMessage({ tone: 'error', text: errorText(err) }),
            });
          }}
        >
          <CallsignInput
            label="Or add one by callsign"
            hint="For someone who hasn’t asked to work your events yet."
            value={callsign}
            onChange={(e) => setCallsign(e.target.value)}
          />
          <div>
            <Button
              type="submit"
              variant="secondary"
              disabled={!callsign.trim() || appointByCallsign.isPending}
            >
              Add by callsign
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

/** Event Organizer accounts linked to the event (FR-1.8, FR-3.11). */
export function OrganizersSection({ event }: { event: EventDetail }) {
  const canLink = event.permissions.linkOrganizers;
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState<string | null>(null);
  const accounts = useOrganizerAccounts(event.id, canLink);
  const link = useEventChange(event.id, (userId: string) =>
    api(`/api/v1/events/${event.id}/organizers/${userId}`, { method: 'PUT' }),
  );
  const unlink = useEventChange(event.id, (userId: string) =>
    api(`/api/v1/events/${event.id}/organizers/${userId}`, { method: 'DELETE' }),
  );
  const linked = new Set(event.organizers.map((o) => o.id));
  const candidates = (accounts.data ?? []).filter((a) => !linked.has(a.id));

  return (
    <Section title="Event Organizer logins">
      <p className="text-sm text-text-soft">
        Optional read-only logins for the event’s organizers (FR-1.10). They see this event’s
        details, stations and schedule.
      </p>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {event.organizers.length > 0 && (
        <ul aria-label="Event Organizer logins" className="flex flex-col gap-2">
          {event.organizers.map((person) => (
            <Panel variant="item" as="li" key={person.id}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <PersonLine person={person} />
                </div>
                {canLink && (
                  <button
                    type="button"
                    className={`${smallKey} border-alert text-alert`}
                    onClick={() => {
                      setError(null);
                      if (window.confirm(`Unlink ${person.fullName} from this event?`))
                        unlink.mutate(person.id, { onError: (e) => setError(errorText(e)) });
                    }}
                  >
                    Unlink <span className="sr-only">{person.fullName}</span>
                  </button>
                )}
              </div>
            </Panel>
          ))}
        </ul>
      )}
      {canLink && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            setError(null);
            link.mutate(chosen, {
              onSuccess: () => setChosen(''),
              onError: (e) => setError(errorText(e)),
            });
          }}
        >
          <Select
            label="Link an existing login"
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            options={[
              { value: '', label: 'Choose an Event Organizer' },
              ...candidates.map((a) => ({ value: a.id, label: `${a.fullName} (${a.email})` })),
            ]}
          />
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" variant="secondary" disabled={!chosen || link.isPending}>
              Link login
            </Button>
            <Link to="/admin/invitations" className="focus-ring text-sm text-accent-text underline">
              Invite a new Event Organizer
            </Link>
          </div>
        </form>
      )}
    </Section>
  );
}
