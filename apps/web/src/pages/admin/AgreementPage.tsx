import { lazy, Suspense, useState } from 'react';
import { Button, ErrorState, FormMessage, LoadingState } from '../../components/ui/index.ts';
import { useAgreementVersions, usePublishAgreement } from '../../lib/event-admin.ts';
import { PageHeader } from '../PageHeader.tsx';

const RichTextEditor = lazy(async () => ({
  default: (await import('../events/RichTextEditor.tsx')).RichTextEditor,
}));

/**
 * The Event Administrator agreement (FR-1.15, FR-1.19): the current text, and
 * publishing a new version, which every Event Administrator must accept before
 * using their rights again. Earlier versions are kept.
 */
export function AgreementPage() {
  const versions = useAgreementVersions();
  const publish = usePublishAgreement();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Event Administrator agreement">
        Members accept this before they become Event Administrators. Publishing a new version asks
        every Event Administrator to accept it before they can run their events again.
      </PageHeader>
      {message && (
        <div className="mb-4 max-w-3xl">
          <FormMessage tone="success">{message}</FormMessage>
        </div>
      )}
      {versions.isPending ? (
        <LoadingState />
      ) : versions.isError ? (
        <ErrorState
          message="Couldn't load the agreement."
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
                  if (
                    !window.confirm(
                      'Publish this as a new version? Every Event Administrator will have to accept it before running their events again.',
                    )
                  )
                    return;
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
          <ol aria-label="Versions" className="flex flex-col gap-6">
            {versions.data.map((v, i) => (
              <li key={v.id} className="flex flex-col gap-2">
                <h2 className="label-caps">
                  Version {v.version}
                  {i === 0 ? ' (current)' : ''} · published{' '}
                  {new Date(v.publishedAt).toLocaleDateString()}
                  {v.publishedBy ? ` by ${v.publishedBy}` : ''} · accepted by {v.acceptedCount}
                </h2>
                {i === 0 ? (
                  // Sanitized on the server before it was stored (TR-5.15).
                  <div className="lcd rich-text p-5" dangerouslySetInnerHTML={{ __html: v.body }} />
                ) : (
                  <details className="lcd p-4">
                    <summary className="focus-ring cursor-pointer">
                      Show version {v.version}
                    </summary>
                    <div className="rich-text mt-3" dangerouslySetInnerHTML={{ __html: v.body }} />
                  </details>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}
