import {
  IMPORT_MAX_ROWS,
  importRowsFromCsv,
  type ImportOutcome,
  type ImportResultRow,
  type ImportRow,
} from '@hamcomms/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, FormMessage, Panel, Select } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useGroups } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';

const OUTCOMES: Record<ImportOutcome, string> = {
  invite: 'Will be invited',
  member: 'Skipped: already a member',
  invited: 'Skipped: already invited',
  duplicate: 'Skipped: listed twice',
  invalid: 'Skipped: needs fixing',
};

const MAX_BYTES = 1_000_000;

/**
 * FR-16.2: Administrators import people from a CSV file (Name, Email and
 * optionally Callsign), preview who will be invited, and send Operator
 * invitations, optionally to join a group.
 */
export function ImportPeoplePage() {
  const fileId = useId();
  const groups = useGroups({});
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [groupId, setGroupId] = useState('');
  const [preview, setPreview] = useState<ImportResultRow[] | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const run = useMutation({
    mutationFn: (send: boolean) =>
      api<{ rows: ImportResultRow[]; sent: number }>('/api/v1/invitations/import', {
        method: 'POST',
        body: { rows, groupId: groupId || null, send },
      }),
    onSuccess: (result, send) => {
      setPreview(result.rows);
      if (send) setSent(result.sent);
    },
  });
  const inviting = preview?.filter((r) => r.outcome === 'invite').length ?? 0;

  const readFile = async (file: File | undefined) => {
    setRows(null);
    setPreview(null);
    setSent(null);
    setProblem(null);
    run.reset();
    if (!file) return;
    if (file.size > MAX_BYTES) return setProblem('The file is larger than 1 MB.');
    const result = importRowsFromCsv(await file.text());
    if ('problem' in result) return setProblem(result.problem);
    setRows(result.rows);
  };

  return (
    <>
      <PageHeader title="Import people">
        Invite people from a CSV file. Its first row names the columns: Name, Email and, if you have
        them, Callsign. Up to {IMPORT_MAX_ROWS} people at a time; each gets an Operator invitation,
        which you approve by sending it.
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-6">
        <Panel heading="1. Choose the file">
          <div className="flex flex-col gap-2">
            <label htmlFor={fileId} className="label-caps">
              CSV file
            </label>
            <input
              id={fileId}
              type="file"
              accept=".csv,text/csv"
              className="focus-ring text-sm"
              onChange={(e) => void readFile(e.target.files?.[0])}
            />
          </div>
          {problem && <FormMessage tone="error">{problem}</FormMessage>}
          {rows && (
            <p>
              {rows.length} {rows.length === 1 ? 'person' : 'people'} in the file.
            </p>
          )}
          <Select
            label="Group to join (optional)"
            hint="Each person joins this group when they accept."
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            options={[
              { value: '', label: 'No group' },
              ...(groups.data ?? []).map((g) => ({ value: g.id, label: g.name })),
            ]}
          />
          <div>
            <Button
              variant="secondary"
              disabled={!rows || run.isPending}
              onClick={() => {
                setSent(null);
                run.mutate(false);
              }}
            >
              Check the file
            </Button>
          </div>
        </Panel>

        {run.isError && (
          <FormMessage tone="error">
            {run.error instanceof ApiError ? run.error.message : 'The import didn’t work.'}
          </FormMessage>
        )}

        {preview && (
          <Panel heading="2. Check and send">
            {sent !== null ? (
              <FormMessage tone="success">
                Sent {sent} {sent === 1 ? 'invitation' : 'invitations'}.
              </FormMessage>
            ) : (
              <p>
                {inviting} {inviting === 1 ? 'person' : 'people'} will be invited
                {preview.length > inviting ? `; ${preview.length - inviting} skipped` : ''}.
              </p>
            )}
            <div
              className="overflow-x-auto focus-ring"
              tabIndex={0}
              role="group"
              aria-label="Import preview"
            >
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">What happens to each row</caption>
                <thead>
                  <tr>
                    {['Line', 'Name', 'Email', 'What happens'].map((h) => (
                      <th key={h} scope="col" className="label-caps border-b border-line p-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.map((r) => (
                    <tr key={r.line} className="border-b border-line-subtle">
                      <td className="p-2 font-readout">{r.line}</td>
                      <td className="p-2">{r.fullName}</td>
                      <td className="p-2 break-all">{r.email}</td>
                      <td className={`p-2 ${r.outcome === 'invalid' ? 'text-alert' : ''}`}>
                        {OUTCOMES[r.outcome]}
                        {r.message && <span className="block text-text-soft">{r.message}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sent === null && (
              <div>
                <Button
                  disabled={inviting === 0 || run.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Send ${inviting} ${inviting === 1 ? 'invitation' : 'invitations'}?`,
                      )
                    )
                      run.mutate(true);
                  }}
                >
                  Send {inviting} {inviting === 1 ? 'invitation' : 'invitations'}
                </Button>
              </div>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
