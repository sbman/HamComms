import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
import { useClubApplications } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';

const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';

/** FR-17.21: club applications, pending first, for Administrators. */
export function ClubsPage() {
  const [all, setAll] = useState(false);
  const applications = useClubApplications(all);
  return (
    <>
      <PageHeader title="Club applications">
        Before approving, confirm with the club’s representative that the club is involved, using
        contact details from an independent public source, such as the club’s own website.
      </PageHeader>
      <label className="mb-4 flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-[var(--ro-accent-fill)]"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />
        Include decided applications
      </label>
      {applications.isPending ? (
        <LoadingState />
      ) : applications.isError ? (
        <ErrorState
          message="Couldn't load the applications."
          onRetry={() => void applications.refetch()}
        />
      ) : applications.data.length === 0 ? (
        <EmptyState title="No applications waiting" />
      ) : (
        <Panel as="div">
          <div
            className="overflow-x-auto focus-ring"
            tabIndex={0}
            role="group"
            aria-label="Club applications"
          >
            <table className="w-full min-w-[640px] border-collapse">
              <caption className="sr-only">Club applications</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    Club
                  </th>
                  <th scope="col" className={th}>
                    Kind
                  </th>
                  <th scope="col" className={th}>
                    Applicant
                  </th>
                  <th scope="col" className={th}>
                    Status
                  </th>
                  <th scope="col" className={th}>
                    Received
                  </th>
                </tr>
              </thead>
              <tbody>
                {applications.data.map((a) => (
                  <tr key={a.id}>
                    <td className={td}>
                      <Link
                        to={`/admin/clubs/${a.id}`}
                        className="focus-ring text-accent-text underline"
                      >
                        {a.clubName}
                      </Link>
                    </td>
                    <td className={td}>
                      {a.kind === 'new' ? 'New club' : 'Name or callsign change'}
                    </td>
                    <td className={td}>{a.applicant ?? '—'}</td>
                    <td className={`${td} font-readout text-sm uppercase`}>{a.status}</td>
                    <td className={`${td} font-readout text-sm`}>
                      {new Date(a.createdAt).toLocaleDateString()}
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
