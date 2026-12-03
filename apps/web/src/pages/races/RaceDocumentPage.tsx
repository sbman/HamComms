import type { RaceDocumentKind } from '@raceorg/shared';
import { lazy, Suspense, useState } from 'react';
import { Button, EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useRaceChange, useRaceDocuments } from '../../lib/races.ts';
import { RaceFilesSection } from './race-files.tsx';
import { useCurrentRace } from './race-context.ts';

const RichTextEditor = lazy(async () => ({
  default: (await import('./RichTextEditor.tsx')).RichTextEditor,
}));

const TITLES: Record<RaceDocumentKind, string> = {
  documentation: 'Documentation',
  guidelines: 'Guidelines',
};

/**
 * The race's documentation page with its files (FR-4.7), or its guidelines
 * (FR-4.8). Everyone who can see the race can read them (FR-4.9).
 */
export function RaceDocumentPage({ kind }: { kind: RaceDocumentKind }) {
  const race = useCurrentRace();
  const documents = useRaceDocuments(race.id);
  const [editing, setEditing] = useState(false);
  const save = useRaceChange(race.id, (html: string) =>
    api(`/api/v1/races/${race.id}/documents/${kind}`, { method: 'PUT', body: { html } }),
  );
  const title = TITLES[kind];

  if (documents.isPending) return <LoadingState />;
  if (documents.isError)
    return (
      <ErrorState
        message={`Couldn't load the ${title.toLowerCase()}.`}
        onRetry={() => void documents.refetch()}
      />
    );
  const html = documents.data[kind];

  return (
    <div className="flex max-w-3xl flex-col gap-10">
      <section aria-label={title} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold tracking-[0.06em] text-accent-text uppercase">
            {title}
          </h2>
          {race.permissions.manage && !editing && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit <span className="sr-only">{title.toLowerCase()}</span>
            </Button>
          )}
        </div>
        {editing ? (
          <Suspense fallback={<LoadingState label="Loading editor" />}>
            <RichTextEditor
              label={title}
              initialHtml={html}
              onSave={async (value) => {
                await save.mutateAsync(value);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          </Suspense>
        ) : html ? (
          // Sanitized on the server against an allow-list before it was stored (TR-5.15).
          <div className="rich-text" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <EmptyState title={`No ${title.toLowerCase()} yet`}>
            {race.permissions.manage
              ? kind === 'documentation'
                ? 'Add course notes, frequency plans and anything operators should read first.'
                : 'Add operating procedures, check-in instructions and what to wear.'
              : null}
          </EmptyState>
        )}
      </section>
      {kind === 'documentation' && <RaceFilesSection race={race} />}
    </div>
  );
}
