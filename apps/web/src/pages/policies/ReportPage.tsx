import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  CallsignInput,
  FormMessage,
  Panel,
  TextAreaField,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { PageHeader } from '../PageHeader.tsx';

type Subject = 'event' | 'group' | 'member';

/**
 * FR-21.5: tell the Administrators about an event, group or member, for
 * example misuse of contact details. Opened from an event or group page
 * (with its id), or from the profile for a member (by callsign).
 */
export function ReportPage() {
  const [params] = useSearchParams();
  const type =
    (['event', 'group', 'member'] as const).find((t) => t === params.get('type')) ?? 'member';
  const id = params.get('id') ?? '';
  const name = params.get('name') ?? '';
  const [callsign, setCallsign] = useState('');
  const [explanation, setExplanation] = useState('');
  const [sent, setSent] = useState(false);
  const send = useMutation({
    mutationFn: (body: { subjectType: Subject; subject: string; explanation: string }) =>
      api('/api/v1/member-reports', { method: 'POST', body }),
    onSuccess: () => setSent(true),
  });
  const fieldErrors = send.error instanceof ApiError ? send.error.fields : undefined;

  if (sent)
    return (
      <>
        <PageHeader title="Report sent" />
        <FormMessage tone="success">
          Thank you. The Administrators have been told and will look into it.
        </FormMessage>
        <p className="mt-6">
          <Link to="/home" className="focus-ring text-accent-text underline">
            Back to Home
          </Link>
        </p>
      </>
    );
  return (
    <div className="max-w-xl">
      <PageHeader title="Report to the Administrators">
        {type === 'member'
          ? 'Tell the Administrators about a member, for example misuse of contact details.'
          : `Tell the Administrators about the ${type} ${name || ''}, for example misuse of contact details or content that doesn’t belong here.`}{' '}
        Only Administrators see reports.
      </PageHeader>
      <Panel as="div">
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate({
              subjectType: type,
              subject: type === 'member' ? callsign : id,
              explanation,
            });
          }}
        >
          {send.isError && !fieldErrors && (
            <FormMessage tone="error">
              {send.error instanceof ApiError ? send.error.message : 'That didn’t work.'}
            </FormMessage>
          )}
          {type === 'member' && (
            <CallsignInput
              label="Their callsign"
              value={callsign}
              onChange={(e) => setCallsign(e.target.value)}
              error={fieldErrors?.subject}
            />
          )}
          <TextAreaField
            label="What happened"
            rows={5}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            error={fieldErrors?.explanation}
          />
          <div>
            <Button type="submit" disabled={send.isPending}>
              Send report
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
