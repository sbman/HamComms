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
  Panel,
  TextAreaField,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useOperatorHistory, type HistoryEntryInput } from '../../lib/history.ts';
import { HistoryList } from '../history/history-parts.tsx';

/**
 * FR-14.3, FR-14.4: an operator's history; Administrators also add events
 * worked before HamComms. Event managers see it for operators who asked to
 * work their events.
 */
export function OperatorHistory({
  userId,
  name,
  canAdd = true,
}: {
  userId: string;
  name: string;
  canAdd?: boolean;
}) {
  const { history, add, remove } = useOperatorHistory(userId);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <Panel
      heading="History"
      className="max-w-xl"
      action={
        canAdd &&
        !adding && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Add a past event
          </Button>
        )
      }
    >
      {message && <FormMessage tone="success">{message}</FormMessage>}
      {adding && (
        <EntryForm
          variant="item"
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
        canAdd ? (
          <ErrorState message="Couldn't load the history." onRetry={() => void history.refetch()} />
        ) : (
          <p className="text-sm text-text-soft">
            History is shown for operators who asked to work your events.
          </p>
        )
      ) : history.data.length === 0 ? (
        <EmptyState title="No events yet">{name} hasn’t worked a completed event.</EmptyState>
      ) : (
        <HistoryList
          entries={history.data}
          actions={(e) =>
            canAdd &&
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
    </Panel>
  );
}

export function EntryForm({
  onSave,
  onCancel,
  label = 'Add a past event',
  variant = 'section',
}: {
  onSave: (input: HistoryEntryInput) => Promise<unknown>;
  onCancel: () => void;
  label?: string;
  /** An item inside a section panel, or a panel of its own. */
  variant?: 'section' | 'item';
}) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<HistoryEntryInput, unknown, z.output<typeof historyEntrySchema>>({
    resolver: zodResolver(historyEntrySchema),
    defaultValues: { eventName: '', eventDate: '', stationName: '', notes: '' },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <Panel variant={variant} as="div">
      <form
        noValidate
        aria-label={label}
        className="flex flex-col gap-4"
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
    </Panel>
  );
}
