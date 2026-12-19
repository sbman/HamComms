import type { OperatorSummary } from '@hamcomms/shared';
import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useId } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ErrorState, GearIcon, LoadingState, Panel, Select } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useGearCategories } from '../../lib/profile.ts';
import { useSession } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';

/**
 * FR-8.5, FR-7.7: operators' contact details and gear, filterable by gear
 * category. Administrators see everyone; event managers, their events' operators.
 */
export function OperatorsPage() {
  const { data: user } = useSession();
  const [params, setParams] = useSearchParams();
  const searchId = useId();
  const categoryId = params.get('category') ?? '';
  const q = params.get('q') ?? '';
  const deferredQ = useDeferredValue(q);
  const categories = useGearCategories();
  const operators = useQuery({
    queryKey: ['operators', categoryId, deferredQ],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams();
      if (categoryId) query.set('categoryId', categoryId);
      if (deferredQ.trim()) query.set('q', deferredQ.trim());
      return api<{ operators: OperatorSummary[] }>(`/api/v1/operators?${query}`, { signal });
    },
    placeholderData: (previous) => previous,
  });

  const setParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  return (
    <>
      <PageHeader title="Operators">
        {user?.isAdmin
          ? 'Everyone’s contact details and the gear they could bring.'
          : 'The operators who asked to work, or work, the events you manage: their contact details and the gear they could bring.'}
      </PageHeader>
      <Panel as="div" className="mb-6 max-w-3xl">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor={searchId} className="label-caps">
              Search
            </label>
            <input
              id={searchId}
              type="search"
              value={q}
              onChange={(e) => setParam('q', e.target.value)}
              placeholder="Name, callsign or email"
              className="focus-ring h-12 w-full rounded border border-b-2 border-line border-b-accent-fill bg-lcd px-3.5 text-base text-text"
            />
          </div>
          <Select
            label="Has gear"
            value={categoryId}
            onChange={(e) => setParam('category', e.target.value)}
            options={[
              { value: '', label: 'Any (show everyone)' },
              ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </div>
      </Panel>

      {operators.isPending ? (
        <LoadingState />
      ) : operators.isError ? (
        <ErrorState message="Couldn't load operators." onRetry={() => void operators.refetch()} />
      ) : operators.data.operators.length === 0 ? (
        <p className="text-text-soft">No operators match.</p>
      ) : (
        <Panel as="div">
          <div
            className="overflow-x-auto focus-ring"
            tabIndex={0}
            role="group"
            aria-label="Operators"
          >
            <p role="status" className="sr-only">
              {operators.data.operators.length} operators
            </p>
            <table className="w-full min-w-[760px] border-collapse">
              <caption className="sr-only">Operators</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    Callsign
                  </th>
                  <th scope="col" className={th}>
                    Name
                  </th>
                  <th scope="col" className={th}>
                    Contact
                  </th>
                  <th scope="col" className={th}>
                    Shirt
                  </th>
                  <th scope="col" className={th}>
                    Gear
                  </th>
                </tr>
              </thead>
              <tbody>
                {operators.data.operators.map((op) => (
                  <tr key={op.id} className={op.active ? '' : 'opacity-60'}>
                    <td className={`${td} font-readout`}>
                      <Link
                        to={`/admin/operators/${op.id}`}
                        className="focus-ring text-accent-text underline"
                      >
                        {op.callsign}
                      </Link>
                    </td>
                    <td className={td}>
                      {op.fullName}
                      {!op.active && (
                        <span className="block font-readout text-xs text-alert uppercase">
                          Deactivated
                        </span>
                      )}
                    </td>
                    <td className={`${td} text-sm`}>
                      <span className="block">{op.mobilePhone ?? '—'}</span>
                      <span className="block text-text-soft">{op.email}</span>
                    </td>
                    <td className={`${td} font-readout`}>{op.tshirtSize ?? '—'}</td>
                    <td className={td}>
                      {op.gear.length === 0 ? (
                        <span className="text-text-soft">None listed</span>
                      ) : (
                        <ul className="flex flex-wrap gap-2 text-accent-text">
                          {op.gear.map((g) => (
                            <li
                              key={g.categoryId}
                              className="flex items-center gap-1"
                              title={g.categoryName}
                            >
                              {g.icon && <GearIcon name={g.icon} size={20} />}
                              <span className="sr-only">{g.categoryName}</span>
                              {g.quantity > 1 && (
                                <span className="font-readout text-xs">×{g.quantity}</span>
                              )}
                              {!g.icon && <span className="text-xs">{g.categoryName}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
