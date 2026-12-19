import { Link, useNavigate } from 'react-router';
import { Panel } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useGroupChange } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';
import { ClubApplicationForm, GroupForm } from './group-forms.tsx';

const back = (
  <p className="mb-2">
    <Link to="/groups" className="focus-ring text-sm text-accent-text underline">
      ← All groups
    </Link>
  </p>
);

/** FR-17.2: an Event Administrator starts a team and becomes its first Group Manager. */
export function GroupCreatePage() {
  const navigate = useNavigate();
  const create = useGroupChange(null, (input: unknown) =>
    api<{ id: string }>('/api/v1/groups', { method: 'POST', body: input }),
  );
  return (
    <>
      {back}
      <PageHeader title="New group">
        You’ll be its first Group Manager. To show it as a verified club, apply for a club instead.
      </PageHeader>
      <Panel as="div" className="max-w-xl">
        <GroupForm
          submitLabel="Start group"
          onSave={async (input) => {
            const { id } = await create.mutateAsync(input);
            await navigate(`/groups/${id}`);
          }}
        />
      </Panel>
    </>
  );
}

/** FR-17.16: applying to create a club; it works as a team until an Administrator approves it. */
export function ClubApplyPage() {
  const navigate = useNavigate();
  const apply = useGroupChange(null, (input: unknown) =>
    api<{ groupId: string }>('/api/v1/club-applications', { method: 'POST', body: input }),
  );
  return (
    <>
      {back}
      <PageHeader title="Apply for a club">
        For an established amateur radio club or similar organization. The group works as a team
        until an Administrator has confirmed with the club’s representative that the club is
        involved; then it is shown as a verified club.
      </PageHeader>
      <Panel as="div" className="max-w-xl">
        <ClubApplicationForm
          submitLabel="Send application"
          onSave={async (input) => {
            const { groupId } = await apply.mutateAsync(input);
            await navigate(`/groups/${groupId}`);
          }}
        />
      </Panel>
    </>
  );
}
