import {
  helperSchema,
  type GroupDetail,
  type HelperInput,
  type HelperView,
} from '@hamcomms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import {
  Button,
  CallsignInput,
  DisplayField,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  Select,
  TextAreaField,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import {
  useGroupChange,
  useHelperHistory,
  useHelperMatches,
  useHelpers,
} from '../../lib/groups.ts';
import { useGearCategories } from '../../lib/profile.ts';
import { formatEventDates } from '../../lib/format.ts';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'The change could not be saved.';

/** Adding or editing a helper (FR-11.8). */
function HelperForm({
  helper,
  onSave,
  onCancel,
}: {
  helper?: HelperView;
  onSave: (input: HelperInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const categories = useGearCategories();
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<HelperInput>({
    resolver: zodResolver(helperSchema) as never,
    defaultValues: {
      fullName: helper?.fullName ?? '',
      callsign: helper?.callsign ?? '',
      mobilePhone: helper?.mobilePhone ?? '',
      notes: helper?.notes ?? '',
      gear: (helper?.gear ?? []).map((g) => ({
        categoryId: g.categoryId,
        description: g.description ?? '',
        quantity: g.quantity,
      })),
    },
  });
  const gear = useFieldArray({ control: form.control, name: 'gear' });
  const { errors, isSubmitting } = form.formState;
  return (
    <form
      noValidate
      aria-label={helper ? `Change ${helper.fullName}` : 'Add a helper'}
      className="flex flex-col gap-4 rounded border border-line-subtle p-4"
      onSubmit={form.handleSubmit(async (values) => {
        setMessage(null);
        try {
          await onSave(values);
        } catch (error) {
          setMessage(applyServerErrors(error, form.setError));
        }
      })}
    >
      {message && <FormMessage tone="error">{message}</FormMessage>}
      <p className="text-sm text-text-soft">
        Add a phone number only with the person’s permission: they haven’t agreed to HamComms’s
        terms.
      </p>
      <DisplayField label="Name" error={errors.fullName?.message} {...form.register('fullName')} />
      <CallsignInput
        label="Callsign (optional)"
        error={errors.callsign?.message}
        {...form.register('callsign')}
      />
      <DisplayField
        label="Mobile phone (optional)"
        type="tel"
        error={errors.mobilePhone?.message}
        {...form.register('mobilePhone')}
      />
      <TextAreaField
        label="Notes (optional)"
        hint="What they help with, for example setting up or operating."
        error={errors.notes?.message}
        {...form.register('notes')}
      />
      <fieldset className="flex flex-col gap-3">
        <legend className="label-caps mb-2">Gear they bring</legend>
        {gear.fields.map((field, i) => (
          <div key={field.id} className="grid gap-2 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end">
            <Select
              label="Kind"
              options={[
                { value: '', label: 'Choose…' },
                ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name })),
              ]}
              error={errors.gear?.[i]?.categoryId?.message}
              {...form.register(`gear.${i}.categoryId`)}
            />
            <DisplayField
              label="Description (optional)"
              {...form.register(`gear.${i}.description`)}
            />
            <DisplayField
              label="Quantity"
              type="number"
              min={1}
              max={99}
              {...form.register(`gear.${i}.quantity`)}
            />
            <Button variant="secondary" onClick={() => gear.remove(i)}>
              Remove <span className="sr-only">gear {i + 1}</span>
            </Button>
          </div>
        ))}
        <div>
          <Button
            variant="secondary"
            onClick={() => gear.append({ categoryId: '', description: '', quantity: 1 })}
          >
            Add gear
          </Button>
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {helper ? 'Save helper' : 'Add helper'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** FR-11.12: where a helper has worked. */
function HelperHistory({ groupId, helperId }: { groupId: string; helperId: string }) {
  const history = useHelperHistory(groupId, helperId);
  if (history.isPending) return <LoadingState label="Loading history" />;
  if (history.isError) return <ErrorState message="Couldn't load the history." />;
  if (history.data.length === 0) return <p className="text-sm text-text-soft">No events yet.</p>;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {history.data.map((e) => (
        <li key={e.assignmentId}>
          <Link to={`/events/${e.eventId}`} className="focus-ring text-accent-text underline">
            {e.eventName}
          </Link>{' '}
          · {formatEventDates(e.eventDate, e.eventDate)} · {e.stationName}
          {e.attendance === 'no_show' && ' · no-show'}
        </li>
      ))}
    </ul>
  );
}

/** FR-14.7: new members who may be one of the group's helpers. */
function HelperMatches({ group }: { group: GroupDetail }) {
  const matches = useHelperMatches(group.id, true);
  const decide = useGroupChange(group.id, ({ id, confirm }: { id: string; confirm: boolean }) =>
    api(`/api/v1/groups/${group.id}/helper-matches/${id}`, { method: 'POST', body: { confirm } }),
  );
  if (!matches.data || matches.data.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="label-caps">Is this one of your helpers?</h3>
      {decide.isError && <FormMessage tone="error">{errorText(decide.error)}</FormMessage>}
      <ul aria-label="Possible matches" className="flex flex-col gap-2">
        {matches.data.map((m) => (
          <Panel variant="item" as="li" key={m.id}>
            <p>
              {m.member.fullName} ({m.member.callsign}) joined HamComms with the callsign of your
              helper {m.helper.fullName}. If they’re the same person, their last 60 days of helping
              become part of their history.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: m.id, confirm: true })}
              >
                Same person <span className="sr-only">: {m.helper.fullName}</span>
              </Button>
              <Button
                variant="secondary"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: m.id, confirm: false })}
              >
                Not the same <span className="sr-only">: {m.helper.fullName}</span>
              </Button>
            </div>
          </Panel>
        ))}
      </ul>
    </div>
  );
}

/**
 * Helpers who aren't on HamComms (FR-11.8–FR-11.13): the group's members see
 * them; its Group Managers add, change and remove them.
 */
export function HelpersPanel({ group, canManage }: { group: GroupDetail; canManage: boolean }) {
  const helpers = useHelpers(group.id, true);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const add = useGroupChange(group.id, (input: HelperInput) =>
    api(`/api/v1/groups/${group.id}/helpers`, { method: 'POST', body: input }),
  );
  const save = useGroupChange(group.id, ({ id, input }: { id: string; input: HelperInput }) =>
    api(`/api/v1/groups/${group.id}/helpers/${id}`, { method: 'PUT', body: input }),
  );
  const remove = useGroupChange(group.id, (id: string) =>
    api(`/api/v1/groups/${group.id}/helpers/${id}`, { method: 'DELETE' }),
  );

  return (
    <Panel heading="Helpers not on HamComms">
      <p className="text-sm text-text-soft">
        People who help at stations without a HamComms account: setting up, cleaning up, support or
        operating. Event managers in this group can assign them like members.
      </p>
      {canManage && <HelperMatches group={group} />}
      {remove.isError && <FormMessage tone="error">{errorText(remove.error)}</FormMessage>}
      {helpers.isPending ? (
        <LoadingState label="Loading helpers" />
      ) : helpers.isError ? (
        <ErrorState message="Couldn't load the helpers." onRetry={() => void helpers.refetch()} />
      ) : helpers.data.length === 0 && editing !== 'new' ? (
        <EmptyState title="No helpers yet">
          {canManage ? 'Add the people who help without a HamComms account.' : null}
        </EmptyState>
      ) : (
        <ul aria-label={`Helpers of ${group.name}`} className="flex flex-col gap-3">
          {helpers.data.map((h) =>
            editing === h.id ? (
              <li key={h.id}>
                <HelperForm
                  helper={h}
                  onCancel={() => setEditing(null)}
                  onSave={async (input) => {
                    await save.mutateAsync({ id: h.id, input });
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <Panel variant="item" as="li" key={h.id}>
                <p>
                  <span className="font-semibold">{h.fullName}</span>
                  {h.callsign && (
                    <span className="ml-2 font-readout text-accent-text">{h.callsign}</span>
                  )}
                </p>
                {(h.mobilePhone || h.notes) && (
                  <p className="text-sm text-text-soft">
                    {[h.mobilePhone, h.notes].filter(Boolean).join(' · ')}
                  </p>
                )}
                {h.gear.length > 0 && (
                  <p className="text-sm">
                    Brings:{' '}
                    {h.gear
                      .map(
                        (g) =>
                          `${g.quantity > 1 ? `${g.quantity} × ` : ''}${g.description ?? g.categoryName}`,
                      )
                      .join(', ')}
                  </p>
                )}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    aria-expanded={history === h.id}
                    onClick={() => setHistory(history === h.id ? null : h.id)}
                  >
                    History <span className="sr-only">of {h.fullName}</span>
                  </Button>
                  {canManage && (
                    <>
                      <Button variant="secondary" onClick={() => setEditing(h.id)}>
                        Change <span className="sr-only">{h.fullName}</span>
                      </Button>
                      <Button
                        variant="danger"
                        disabled={remove.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Remove ${h.fullName}? Events they worked stay in the history; their phone, notes and gear are deleted, and future assignments are removed.`,
                            )
                          )
                            remove.mutate(h.id);
                        }}
                      >
                        Remove <span className="sr-only">{h.fullName}</span>
                      </Button>
                    </>
                  )}
                </div>
                {history === h.id && <HelperHistory groupId={group.id} helperId={h.id} />}
              </Panel>
            ),
          )}
        </ul>
      )}
      {canManage &&
        (editing === 'new' ? (
          <HelperForm
            onCancel={() => setEditing(null)}
            onSave={async (input) => {
              await add.mutateAsync(input);
              setEditing(null);
            }}
          />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setEditing('new')}>
              Add a helper
            </Button>
          </div>
        ))}
    </Panel>
  );
}
