import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  type AuditEntityType,
  type AuditEntryView,
} from '@hamcomms/shared';
import { useSearchParams } from 'react-router';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { useAudit } from '../../lib/admin.ts';
import { PageHeader } from '../PageHeader.tsx';

const th = 'label-caps border-b border-line p-2 text-left font-normal';
const td = 'border-b border-line-subtle p-2 align-top';

const show = (v: unknown) =>
  v === null || v === undefined || v === ''
    ? '—'
    : Array.isArray(v) || typeof v === 'object'
      ? JSON.stringify(v)
      : String(v);

/** "venue: — → Ridgeline Trailhead; status: planned → open". */
function changesText(changes: AuditEntryView['changes']) {
  return Object.entries(changes)
    .map(([field, value]) =>
      Array.isArray(value) && value.length === 2
        ? `${field}: ${show(value[0])} → ${show(value[1])}`
        : `${field}: ${show(value)}`,
    )
    .join('; ');
}

/** The audit log (FR-16.3): who did what, when, newest first. */
export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const filters = {
    entityType: params.get('entityType') ?? undefined,
    action: params.get('action') ?? undefined,
    from: params.get('from') ?? undefined,
    until: params.get('until') ?? undefined,
    page: Math.max(1, Number(params.get('page')) || 1),
  };
  const audit = useAudit(filters);
  const set = (key: string, value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'page') next.delete('page');
      return next;
    });
  const total = audit.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (audit.data?.pageSize ?? 50)));

  return (
    <>
      <PageHeader title="Audit log">
        Every change to events, stations, assignments, invitations, accounts, reports and settings,
        newest first. Entries can’t be changed or deleted.
      </PageHeader>
      <div className="flex max-w-6xl flex-col gap-4">
        <Panel as="div">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="What"
              value={filters.entityType ?? ''}
              onChange={(e) => set('entityType', e.target.value)}
              options={[
                { value: '', label: 'Everything' },
                ...Object.entries(AUDIT_ENTITY_LABELS).map(([value, label]) => ({ value, label })),
              ]}
            />
            <Select
              label="Action"
              value={filters.action ?? ''}
              onChange={(e) => set('action', e.target.value)}
              options={[
                { value: '', label: 'Any action' },
                ...Object.entries(AUDIT_ACTION_LABELS).map(([value, label]) => ({ value, label })),
              ]}
            />
            <DisplayField
              label="From"
              type="date"
              value={filters.from ?? ''}
              onChange={(e) => set('from', e.target.value)}
            />
            <DisplayField
              label="Until"
              type="date"
              value={filters.until ?? ''}
              onChange={(e) => set('until', e.target.value)}
            />
          </div>
        </Panel>
        {audit.isPending ? (
          <LoadingState />
        ) : audit.isError ? (
          <ErrorState message="Couldn't load the audit log." onRetry={() => void audit.refetch()} />
        ) : total === 0 ? (
          <EmptyState title="Nothing recorded">No entries match.</EmptyState>
        ) : (
          <Panel as="div">
            <p aria-live="polite" className="label-caps">
              {total} {total === 1 ? 'entry' : 'entries'}
            </p>
            <div
              className="overflow-x-auto focus-ring"
              tabIndex={0}
              role="group"
              aria-label="Audit log entries"
            >
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <caption className="sr-only">Audit log entries</caption>
                <thead>
                  <tr>
                    {['When', 'Who', 'Action', 'What', 'Details'].map((h) => (
                      <th key={h} scope="col" className={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {audit.data.entries.map((e) => (
                    <tr key={e.id}>
                      <td className={`${td} font-readout whitespace-nowrap`}>
                        {new Date(e.at).toLocaleString()}
                      </td>
                      <td className={td}>{e.actor}</td>
                      <td className={td}>
                        {AUDIT_ACTION_LABELS[e.action]}{' '}
                        {AUDIT_ENTITY_LABELS[e.entityType as AuditEntityType].toLowerCase()}
                      </td>
                      <td className={td}>{e.label}</td>
                      <td className={`${td} break-words`}>{changesText(e.changes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <nav aria-label="Pages" className="flex items-center gap-3">
                <Button
                  variant="secondary"
                  disabled={filters.page <= 1}
                  onClick={() => set('page', String(filters.page - 1))}
                >
                  Previous <span className="sr-only">page</span>
                </Button>
                <span className="font-readout">
                  Page {filters.page} of {pages}
                </span>
                <Button
                  variant="secondary"
                  disabled={filters.page >= pages}
                  onClick={() => set('page', String(filters.page + 1))}
                >
                  Next <span className="sr-only">page</span>
                </Button>
              </nav>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
