import type { AgreementKind } from '@hamcomms/shared';
import { lazy, Suspense, useState } from 'react';
import { Button, ErrorState, FormMessage, LoadingState, Panel } from '../../components/ui/index.ts';
import { useAgreementVersions, usePublishAgreement } from '../../lib/event-admin.ts';
import { PageHeader } from '../PageHeader.tsx';

const RichTextEditor = lazy(async () => ({
  default: (await import('../events/RichTextEditor.tsx')).RichTextEditor,
}));

const TEXTS: Record<
  AgreementKind,
  { title: string; intro: string; confirm: string; name: string }
> = {
  event_admin: {
    title: 'Event Administrator agreement',
    name: 'the agreement',
    intro:
      'Members accept this before they become Event Administrators. Publishing a new version asks every Event Administrator to accept it before they can run their events again.',
    confirm:
      'Publish this as a new version? Every Event Administrator will have to accept it before running their events again.',
  },
  terms: {
    title: 'Terms of use',
    name: 'the terms of use',
    intro:
      'Everyone accepts these when they accept their invitation, and the version they accepted is recorded. A new version is accepted by each member the next time they use HamComms. Have changes checked by someone qualified before publishing them.',
    confirm:
      'Publish this as a new version of the terms of use? Every member will be asked to accept it the next time they use HamComms.',
  },
  privacy: {
    title: 'Privacy policy',
    name: 'the privacy policy',
    intro:
      'Readable by anyone at /privacy, including the data retention periods (Settings). Have changes checked by someone qualified, and tell members before it changes.',
    confirm: 'Publish this as a new version of the privacy policy?',
  },
};

/**
 * The Event Administrator agreement (FR-1.15, FR-1.19) or the terms of use
 * (FR-21.2): the current text, and publishing a new version. Earlier versions
 * are kept.
 */
export function AgreementPage({ kind = 'event_admin' }: { kind?: AgreementKind }) {
  const text = TEXTS[kind];
  const versions = useAgreementVersions(kind);
  const publish = usePublishAgreement(kind);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <>
      <PageHeader title={text.title}>{text.intro}</PageHeader>
      {message && (
        <div className="mb-4 max-w-3xl">
          <FormMessage tone="success">{message}</FormMessage>
        </div>
      )}
      {versions.isPending ? (
        <LoadingState />
      ) : versions.isError ? (
        <ErrorState
          message={`Couldn't load ${text.name}.`}
          onRetry={() => void versions.refetch()}
        />
      ) : (
        <div className="flex max-w-3xl flex-col gap-8">
          {editing ? (
            <Suspense fallback={<LoadingState label="Loading editor" />}>
              <RichTextEditor
                label="New version"
                initialHtml={versions.data[0]?.body ?? ''}
                saveLabel="Publish new version"
                onSave={async (body) => {
                  if (!window.confirm(text.confirm)) return;
                  const { version } = await publish.mutateAsync(body);
                  setEditing(false);
                  setMessage(`Version ${version} published.`);
                }}
                onCancel={() => setEditing(false)}
              />
            </Suspense>
          ) : (
            <div>
              <Button
                variant="secondary"
                onClick={() => {
                  setMessage(null);
                  setEditing(true);
                }}
              >
                Write a new version
              </Button>
            </div>
          )}
          <Panel as="div">
            <ol aria-label="Versions" className="flex flex-col gap-4">
              {versions.data.map((v, i) => (
                <Panel key={v.id} variant="item" as="li">
                  <h2 className="label-caps">
                    Version {v.version}
                    {i === 0 ? ' (current)' : ''} · published{' '}
                    {new Date(v.publishedAt).toLocaleDateString()}
                    {v.publishedBy ? ` by ${v.publishedBy}` : ''} · accepted by {v.acceptedCount}
                  </h2>
                  {i === 0 ? (
                    // Sanitized on the server before it was stored (TR-5.15).
                    <div className="rich-text" dangerouslySetInnerHTML={{ __html: v.body }} />
                  ) : (
                    <details>
                      <summary className="focus-ring cursor-pointer">
                        Show version {v.version}
                      </summary>
                      <div
                        className="rich-text mt-3"
                        dangerouslySetInnerHTML={{ __html: v.body }}
                      />
                    </details>
                  )}
                </Panel>
              ))}
            </ol>
          </Panel>
        </div>
      )}
    </>
  );
}
