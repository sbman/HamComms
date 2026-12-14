import { zodResolver } from '@hookform/resolvers/zod';
import {
  raceContactSchema,
  type OperatorSummary,
  type RaceContact,
  type RaceDetail,
} from '@raceorg/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage, Select } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useRaceChange } from '../../lib/races.ts';
import { PersonLine, Section } from './race-parts.tsx';

const smallKey =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'The change could not be saved.';

interface OrganizerAccount {
  id: string;
  fullName: string;
  email: string;
}

/** Race Organizer accounts that can be linked (FR-3.11); only race managers may ask. */
function useOrganizerAccounts(raceId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['race', raceId, 'organizer-accounts'],
    enabled,
    queryFn: async ({ signal }) =>
      (
        await api<{ accounts: OrganizerAccount[] }>(`/api/v1/races/${raceId}/organizer-accounts`, {
          signal,
        })
      ).accounts,
  });
}

type ContactInput = z.output<typeof raceContactSchema>;
type ContactFormInput = z.input<typeof raceContactSchema>;

function ContactForm({
  race,
  contact,
  onDone,
}: {
  race: RaceDetail;
  contact?: RaceContact;
  onDone: () => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const accounts = useOrganizerAccounts(race.id, race.permissions.linkOrganizers);
  const save = useRaceChange(race.id, (input: ContactInput) =>
    contact
      ? api(`/api/v1/races/${race.id}/contacts/${contact.id}`, { method: 'PUT', body: input })
      : api(`/api/v1/races/${race.id}/contacts`, { method: 'POST', body: input }),
  );
  const form = useForm<ContactFormInput, unknown, ContactInput>({
    resolver: zodResolver(raceContactSchema),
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
    <form
      noValidate
      aria-label={contact ? `Edit ${contact.name}` : 'Add contact'}
      className="lcd flex flex-col gap-4 p-4"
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
        hint="E.g. their role: race director, medical lead."
        error={errors.notes?.message}
        {...form.register('notes')}
      />
      {race.permissions.linkOrganizers && (
        <Select
          label="Race Organizer account (optional)"
          hint="Link the contact to their RaceOrg login, if they have one."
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
  );
}

/** People at the organization putting on the race (FR-4.5). */
export function ContactsSection({ race }: { race: RaceDetail }) {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remove = useRaceChange(race.id, (id: string) =>
    api(`/api/v1/races/${race.id}/contacts/${id}`, { method: 'DELETE' }),
  );

  return (
    <Section
      title="Race organizer contacts"
      action={
        race.permissions.manage &&
        editing === null && (
          <Button variant="secondary" onClick={() => setEditing('new')}>
            Add contact
          </Button>
        )
      }
    >
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {editing === 'new' && <ContactForm race={race} onDone={() => setEditing(null)} />}
      {race.contacts.length === 0 && editing !== 'new' ? (
        <p className="text-text-soft">No contacts yet.</p>
      ) : (
        <ul aria-label="Race organizer contacts" className="flex flex-col gap-2">
          {race.contacts.map((contact) =>
            editing === contact.id ? (
              <li key={contact.id}>
                <ContactForm race={race} contact={contact} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={contact.id} className="lcd flex flex-wrap items-start gap-3 p-4">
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
                {race.permissions.manage && (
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
              </li>
            ),
          )}
        </ul>
      )}
    </Section>
  );
}

/** Race Coordinators (FR-1.5): Administrators appoint and remove them; FR-1.12 notice. */
export function CoordinatorsSection({ race }: { race: RaceDetail }) {
  // Archived races are read-only (FR-15.6).
  const admin = race.permissions.administer && !race.archived;
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const operators = useQuery({
    queryKey: ['operators', 'all'],
    enabled: admin,
    queryFn: async ({ signal }) =>
      (await api<{ operators: OperatorSummary[] }>('/api/v1/operators', { signal })).operators,
  });
  const appoint = useRaceChange(race.id, (userId: string) =>
    api(`/api/v1/races/${race.id}/coordinators/${userId}`, { method: 'PUT' }),
  );
  const remove = useRaceChange(race.id, (userId: string) =>
    api(`/api/v1/races/${race.id}/coordinators/${userId}`, { method: 'DELETE' }),
  );
  const current = new Set(race.coordinators.map((c) => c.id));
  const candidates = (operators.data ?? []).filter((o) => o.active && !current.has(o.id));

  return (
    <Section title="Race Coordinators">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {race.coordinators.length === 0 ? (
        <p className="text-text-soft">No Race Coordinator yet.</p>
      ) : (
        <ul aria-label="Race Coordinators" className="flex flex-col gap-2">
          {race.coordinators.map((person) => (
            <li key={person.id} className="lcd flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <PersonLine person={person} />
              </div>
              {admin && (
                <button
                  type="button"
                  className={`${smallKey} border-alert text-alert`}
                  onClick={() => {
                    setMessage(null);
                    if (window.confirm(`Remove ${person.fullName} as a Race Coordinator?`))
                      remove.mutate(person.id, {
                        onError: (e) => setMessage({ tone: 'error', text: errorText(e) }),
                      });
                  }}
                >
                  Remove <span className="sr-only">{person.fullName}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!chosen) return;
            setMessage(null);
            appoint.mutate(chosen, {
              onSuccess: () => {
                setChosen('');
                setMessage({ tone: 'success', text: 'Race Coordinator added and emailed.' });
              },
              onError: (e) => setMessage({ tone: 'error', text: errorText(e) }),
            });
          }}
        >
          <Select
            label="Add a Race Coordinator"
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            hint="Their name, callsign, email and mobile phone will be visible to this race’s Race Organizers. We’ll email them to let them know."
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
    </Section>
  );
}

/** Race Organizer accounts linked to the race (FR-1.8, FR-3.11). */
export function OrganizersSection({ race }: { race: RaceDetail }) {
  const canLink = race.permissions.linkOrganizers;
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState<string | null>(null);
  const accounts = useOrganizerAccounts(race.id, canLink);
  const link = useRaceChange(race.id, (userId: string) =>
    api(`/api/v1/races/${race.id}/organizers/${userId}`, { method: 'PUT' }),
  );
  const unlink = useRaceChange(race.id, (userId: string) =>
    api(`/api/v1/races/${race.id}/organizers/${userId}`, { method: 'DELETE' }),
  );
  const linked = new Set(race.organizers.map((o) => o.id));
  const candidates = (accounts.data ?? []).filter((a) => !linked.has(a.id));

  return (
    <Section title="Race Organizer logins">
      <p className="text-sm text-text-soft">
        Optional read-only logins for the race’s organizers (FR-1.10). They see this race’s details,
        stations and schedule.
      </p>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {race.organizers.length > 0 && (
        <ul aria-label="Race Organizer logins" className="flex flex-col gap-2">
          {race.organizers.map((person) => (
            <li key={person.id} className="lcd flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <PersonLine person={person} />
              </div>
              {canLink && (
                <button
                  type="button"
                  className={`${smallKey} border-alert text-alert`}
                  onClick={() => {
                    setError(null);
                    if (window.confirm(`Unlink ${person.fullName} from this race?`))
                      unlink.mutate(person.id, { onError: (e) => setError(errorText(e)) });
                  }}
                >
                  Unlink <span className="sr-only">{person.fullName}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canLink && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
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
              { value: '', label: 'Choose a Race Organizer' },
              ...candidates.map((a) => ({ value: a.id, label: `${a.fullName} (${a.email})` })),
            ]}
          />
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" variant="secondary" disabled={!chosen || link.isPending}>
              Link login
            </Button>
            <Link to="/admin/invitations" className="focus-ring text-sm text-accent-text underline">
              Invite a new Race Organizer
            </Link>
          </div>
        </form>
      )}
    </Section>
  );
}
