import { useNavigate } from 'react-router';
import { Panel } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useGroupChange } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';
import { GroupForm } from './group-forms.tsx';

/** FR-17.2: an Event Administrator starts a team and becomes its first Group Manager. */
export function GroupCreatePage() {
  const navigate = useNavigate();
  const create = useGroupChange(null, (input: unknown) =>
    api<{ id: string }>('/api/v1/groups', { method: 'POST', body: input }),
  );
  return (
    <>
      <PageHeader title="New group">
        You’ll be its first Group Manager. To show it as a verified club, start it here, then choose
        Apply to be a verified club at the top of its page.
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
