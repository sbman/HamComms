import { formatDistance, toKm, type EventDetail } from '@hamcomms/shared';
import { useState } from 'react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useEventChange } from '../../lib/events.ts';
import { useGearCategories } from '../../lib/profile.ts';
import { useDistanceUnit, useOperatorSearch } from '../../lib/search.ts';
import { Section } from './event-parts.tsx';

const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';
const DISTANCES = [10, 25, 50, 100, 250];

/**
 * FR-8.5: operators who chose to be found (FR-7.13), near this event, with
 * their gear; never their contact details or home. Inviting one sends an
 * event invitation by email from HamComms (FR-4.20).
 */
export function FindOperators({ event }: { event: EventDetail }) {
  const unit = useDistanceUnit();
  const categories = useGearCategories();
  const [within, setWithin] = useState('50');
  const [categoryId, setCategoryId] = useState('');
  const [filters, setFilters] = useState<{ withinKm: number; categoryId: string } | null>(null);
  const results = useOperatorSearch(event.id, filters);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const invite = useEventChange(event.id, (callsign: string) =>
    api(`/api/v1/events/${event.id}/invitations`, { method: 'POST', body: { people: [callsign] } }),
  );
  const unitName = unit === 'mi' ? 'miles' : 'km';

  return (
    <Section title="Find operators">
      <p className="text-text-soft">
        Operators who chose to be found, near this event. You see their name, callsign, region and
        gear, not their contact details; inviting one emails them from HamComms.
      </p>
      {event.latitude === null ? (
        <p className="text-sm text-text-soft">
          Look up the event’s place under Overview › Edit details first, so distances can be
          measured.
        </p>
      ) : (
        <Panel variant="item" as="div">
          <form
            aria-label="Find operators"
            className="flex flex-wrap items-end gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setMessage(null);
              setFilters({ withinKm: toKm(Number(within), unit), categoryId });
            }}
          >
            <div className="w-44">
              <Select
                label={`Within (${unitName})`}
                value={within}
                onChange={(e) => setWithin(e.target.value)}
                options={DISTANCES.map((d) => ({ value: String(d), label: `${d} ${unitName}` }))}
              />
            </div>
            <div className="w-56">
              <Select
                label="With gear"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                options={[
                  { value: '', label: 'Any gear' },
                  ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>
        </Panel>
      )}
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {filters &&
        (results.isPending ? (
          <LoadingState />
        ) : results.isError ? (
          <ErrorState
            message={
              results.error instanceof ApiError ? results.error.message : 'The search didn’t work.'
            }
            onRetry={() => void results.refetch()}
          />
        ) : results.data.length === 0 ? (
          <EmptyState title="Nobody found">Try a longer distance, or any gear.</EmptyState>
        ) : (
          <div
            className="overflow-x-auto focus-ring"
            tabIndex={0}
            role="group"
            aria-label="Operators found"
          >
            <table className="w-full min-w-[640px] border-collapse">
              <caption className="sr-only">Operators found</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    Operator
                  </th>
                  <th scope="col" className={th}>
                    Region
                  </th>
                  <th scope="col" className={th}>
                    Distance
                  </th>
                  <th scope="col" className={th}>
                    Gear
                  </th>
                  <th scope="col" className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.data.map((op) => (
                  <tr key={op.userId}>
                    <td className={td}>
                      {op.callsign && (
                        <span className="font-readout text-accent-text">{op.callsign} </span>
                      )}
                      {op.fullName}
                    </td>
                    <td className={td}>
                      {[op.county, op.regionName, op.countryCode].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className={`${td} font-readout text-sm`}>
                      {formatDistance(op.distanceKm, unit)}
                    </td>
                    <td className={`${td} text-sm`}>{op.gear.join(', ') || '—'}</td>
                    <td className={td}>
                      {op.involved ? (
                        <span className="text-sm text-text-soft">Invited or involved</span>
                      ) : op.callsign ? (
                        <Button
                          variant="secondary"
                          disabled={invite.isPending}
                          onClick={() =>
                            invite.mutate(op.callsign!, {
                              onSuccess: () => {
                                setMessage({
                                  tone: 'success',
                                  text: `${op.fullName} was invited.`,
                                });
                                void results.refetch();
                              },
                              onError: (e) =>
                                setMessage({
                                  tone: 'error',
                                  text: e instanceof ApiError ? e.message : 'Not invited.',
                                }),
                            })
                          }
                        >
                          Invite <span className="sr-only">{op.fullName}</span>
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </Section>
  );
}
