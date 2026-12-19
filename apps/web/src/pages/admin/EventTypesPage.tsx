import type { EventTypeOption } from '@hamcomms/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  Button,
  DisplayField,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useEventTypes } from '../../lib/events.ts';
import { PageHeader } from '../PageHeader.tsx';

type TypeChanges = { name?: string; archived?: boolean };

const key =
  'key-face focus-ring h-11 min-w-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase disabled:cursor-not-allowed disabled:opacity-40';

function TypeRow({
  type,
  first,
  last,
  onMove,
  onSave,
  busy,
}: {
  type: EventTypeOption;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
  onSave: (changes: TypeChanges) => void;
  busy: boolean;
}) {
  const [name, setName] = useState(type.name);
  return (
    <Panel variant="item" as="li" className={type.archived ? 'opacity-70' : ''}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <DisplayField
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name.trim() !== type.name && onSave({ name: name.trim() })}
          />
        </div>
        <div className="flex gap-1.5">
          <button type="button" className={key} disabled={first || busy} onClick={() => onMove(-1)}>
            <span aria-hidden="true">▲</span>
            <span className="sr-only">Move {type.name} up</span>
          </button>
          <button type="button" className={key} disabled={last || busy} onClick={() => onMove(1)}>
            <span aria-hidden="true">▼</span>
            <span className="sr-only">Move {type.name} down</span>
          </button>
          <button
            type="button"
            className={`${key} ${type.archived ? 'text-ok' : 'text-alert'}`}
            disabled={busy}
            onClick={() => onSave({ archived: !type.archived })}
          >
            {type.archived ? 'Restore' : 'Retire'} <span className="sr-only">{type.name}</span>
          </button>
        </div>
      </div>
    </Panel>
  );
}

/** FR-4.13: Administrators manage the kinds of event. */
export function EventTypesPage() {
  const queryClient = useQueryClient();
  const types = useEventTypes(true);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [newName, setNewName] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['event-types'] });
  const onError = (error: unknown) =>
    setMessage({
      tone: 'error',
      text: error instanceof ApiError ? error.message : 'The change could not be saved.',
    });

  const update = useMutation({
    mutationFn: ({ id, ...changes }: TypeChanges & { id: string }) =>
      api(`/api/v1/event-types/${id}`, { method: 'PATCH', body: changes }),
    onSuccess: refresh,
    onError,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      api('/api/v1/event-types/order', { method: 'POST', body: { ids } }),
    onSuccess: refresh,
    onError,
  });
  const create = useMutation({
    mutationFn: (name: string) => api('/api/v1/event-types', { method: 'POST', body: { name } }),
    onSuccess: () => {
      setNewName('');
      setMessage({ tone: 'success', text: 'Event type added.' });
      void refresh();
    },
    onError,
  });

  if (types.isPending) return <LoadingState />;
  if (types.isError)
    return (
      <ErrorState message="Couldn't load the event types." onRetry={() => void types.refetch()} />
    );
  const list = types.data;

  const move = (index: number, direction: -1 | 1) => {
    const ids = list.map((t) => t.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + direction, 0, moved!);
    reorder.mutate(ids);
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (newName.trim()) create.mutate(newName.trim());
  };

  return (
    <>
      <PageHeader title="Event types">
        The kinds of event Event Administrators choose from. Retired types stay on existing events
        but can't be chosen for new ones.
      </PageHeader>
      <div className="flex max-w-3xl flex-col gap-6">
        {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
        <Panel as="div">
          <form onSubmit={add} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <DisplayField
                label="New event type"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={create.isPending || !newName.trim()}>
              Add event type
            </Button>
          </form>
        </Panel>
        <Panel as="div">
          <ul aria-label="Event types" className="flex flex-col gap-2">
            {list.map((type, i) => (
              <TypeRow
                key={type.id}
                type={type}
                first={i === 0}
                last={i === list.length - 1}
                busy={update.isPending || reorder.isPending}
                onMove={(direction) => move(i, direction)}
                onSave={(changes) => {
                  setMessage(null);
                  update.mutate({ id: type.id, ...changes });
                }}
              />
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
