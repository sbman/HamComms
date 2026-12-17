import { zodResolver } from '@hookform/resolvers/zod';
import { historyEntrySchema } from '@hamcomms/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  TextAreaField,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useOperatorHistory, type HistoryEntryInput } from '../../lib/history.ts';
import { HistoryList } from '../history/history-parts.tsx';

/** FR-14.3, FR-14.4: an operator's history, and adding events worked before HamComms. */
export function OperatorHistory({ userId, name }: { userId: string; name: string }) {
  const { history, add, remove } = useOperatorHistory(userId);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <section aria-labelledby="history-heading" className="flex max-w-xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="history-heading" className="label-caps">
          History
        </h2>
        {!adding && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Add a past event
          </Button>
        )}
      </div>
      {message && <FormMessage tone="success">{message}</FormMessage>}
      {adding && (
        <EntryForm
          onCancel={() => setAdding(false)}
          onSave={async (input) => {
            await add.mutateAsync(input);
            setAdding(false);
            setMessage(`${input.eventName} added.`);
          }}
        />
      )}
      {history.isPending ? (
        <LoadingState />
      ) : history.isError ? (
        <ErrorState message="Couldn't load the history." onRetry={() => void history.refetch()} />
      ) : history.data.length === 0 ? (
        <EmptyState title="No events yet">{name} hasn’t worked a completed event.</EmptyState>
      ) : (
        <HistoryList
          entries={history.data}
          actions={(e) =>
            e.source === 'manual' && (
              <button
                type="button"
                className="focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] text-alert uppercase"
                onClick={() => {
                  if (window.confirm(`Remove ${e.eventName} from ${name}’s history?`))
                    remove.mutate(e.id);
                }}
              >
                Remove <span className="sr-only">{e.eventName}</span>
              </button>
            )
          }
        />
      )}
    </section>
  );
}

function EntryForm({
  onSave,
  onCancel,
}: {
  onSave: (input: HistoryEntryInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<HistoryEntryInput, unknown, z.output<typeof historyEntrySchema>>({
    resolver: zodResolver(historyEntrySchema),
    defaultValues: { eventName: '', eventDate: '', stationName: '', notes: '' },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <form
      noValidate
      aria-label="Add a past event"
      className="lcd flex flex-col gap-4 p-4"
      onSubmit={form.handleSubmit(async (values) => {
        setError(null);
        try {
          await onSave(values);
        } catch (e) {
          setError(applyServerErrors(e, form.setError));
        }
      })}
    >
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <DisplayField
        label="Event name"
        error={errors.eventName?.message}
        {...form.register('eventName')}
      />
      <DisplayField
        label="Event date"
        type="date"
        error={errors.eventDate?.message}
        {...form.register('eventDate')}
      />
      <DisplayField
        label="Station (optional)"
        error={errors.stationName?.message}
        {...form.register('stationName')}
      />
      <TextAreaField
        label="Notes (optional)"
        hint="For example, where the record came from."
        error={errors.notes?.message}
        {...form.register('notes')}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          Add to history
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
