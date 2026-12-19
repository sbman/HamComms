import { GEAR_ICONS, type GearCategory, type GearIconName } from '@hamcomms/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  Button,
  DisplayField,
  ErrorState,
  FormMessage,
  GearIcon,
  LoadingState,
  Panel,
  Select,
  ToggleChip,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { GEAR_CATEGORIES_KEY, useGearCategories } from '../../lib/profile.ts';
import { PageHeader } from '../PageHeader.tsx';

const ICON_OPTIONS = [
  { value: '', label: 'No icon' },
  ...GEAR_ICONS.map((i) => ({ value: i.name, label: i.label })),
];
type CategoryChanges = {
  name?: string;
  icon?: GearIconName | null;
  isRadio?: boolean;
  archived?: boolean;
};

const key =
  'key-face focus-ring h-11 min-w-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase disabled:cursor-not-allowed disabled:opacity-40';

function CategoryRow({
  category,
  first,
  last,
  onMove,
  onSave,
  busy,
}: {
  category: GearCategory;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
  onSave: (changes: CategoryChanges) => void;
  busy: boolean;
}) {
  const [name, setName] = useState(category.name);
  return (
    <Panel variant="item" as="li" className={category.archived ? 'opacity-70' : ''}>
      <div className="flex flex-wrap items-end gap-3">
        <span className="flex size-11 items-center justify-center text-accent-text">
          {category.icon && <GearIcon name={category.icon} size={24} />}
        </span>
        <div className="min-w-48 flex-1">
          <DisplayField
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() =>
              name.trim() && name.trim() !== category.name && onSave({ name: name.trim() })
            }
          />
        </div>
        <div className="min-w-44">
          <Select
            label="Icon"
            value={category.icon ?? ''}
            onChange={(e) => onSave({ icon: (e.target.value || null) as GearIconName | null })}
            options={ICON_OPTIONS}
          />
        </div>
        <ToggleChip
          pressed={category.isRadio}
          disabled={busy}
          onChange={(on) => onSave({ isRadio: on })}
          title="Radios record bands, modes and power output"
        >
          Radio <span className="sr-only">{category.name}</span>
        </ToggleChip>
        <div className="flex gap-1.5">
          <button type="button" className={key} disabled={first || busy} onClick={() => onMove(-1)}>
            <span aria-hidden="true">▲</span>
            <span className="sr-only">Move {category.name} up</span>
          </button>
          <button type="button" className={key} disabled={last || busy} onClick={() => onMove(1)}>
            <span aria-hidden="true">▼</span>
            <span className="sr-only">Move {category.name} down</span>
          </button>
          <button
            type="button"
            className={`${key} ${category.archived ? 'text-ok' : 'text-alert'}`}
            disabled={busy}
            onClick={() => onSave({ archived: !category.archived })}
          >
            {category.archived ? 'Restore' : 'Retire'}{' '}
            <span className="sr-only">{category.name}</span>
          </button>
        </div>
      </div>
    </Panel>
  );
}

/** FR-8.6: Administrators manage gear categories. */
export function GearCategoriesPage() {
  const queryClient = useQueryClient();
  const categories = useGearCategories({ includeRetired: true });
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [newName, setNewName] = useState('');
  const [newIsRadio, setNewIsRadio] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: GEAR_CATEGORIES_KEY });
  const onError = (error: unknown) =>
    setMessage({
      tone: 'error',
      text: error instanceof ApiError ? error.message : 'The change could not be saved.',
    });

  const update = useMutation({
    mutationFn: ({ id, ...changes }: CategoryChanges & { id: string }) =>
      api(`/api/v1/gear-categories/${id}`, { method: 'PATCH', body: changes }),
    onSuccess: refresh,
    onError,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      api('/api/v1/gear-categories/order', { method: 'POST', body: { ids } }),
    onSuccess: refresh,
    onError,
  });
  const create = useMutation({
    mutationFn: (body: { name: string; isRadio: boolean }) =>
      api('/api/v1/gear-categories', { method: 'POST', body: { ...body, icon: null } }),
    onSuccess: () => {
      setNewName('');
      setNewIsRadio(false);
      setMessage({ tone: 'success', text: 'Category added.' });
      void refresh();
    },
    onError,
  });

  if (categories.isPending) return <LoadingState />;
  if (categories.isError)
    return (
      <ErrorState message="Couldn't load categories." onRetry={() => void categories.refetch()} />
    );
  const list = categories.data;

  const move = (index: number, direction: -1 | 1) => {
    const ids = list.map((c) => c.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + direction, 0, moved!);
    reorder.mutate(ids);
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (newName.trim()) create.mutate({ name: newName.trim(), isRadio: newIsRadio });
  };

  return (
    <>
      <PageHeader title="Gear categories">
        The categories operators file their gear under. Radio categories also record bands, modes
        and power output. Retired categories stay on existing gear but can't be chosen for new
        items.
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-6">
        {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
        <Panel as="div">
          <form onSubmit={add} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <DisplayField
                label="New category"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <ToggleChip pressed={newIsRadio} onChange={setNewIsRadio}>
              Radio
            </ToggleChip>
            <Button type="submit" disabled={create.isPending || !newName.trim()}>
              Add category
            </Button>
          </form>
        </Panel>
        <Panel as="div">
          <ul aria-label="Gear categories" className="flex flex-col gap-2">
            {list.map((category, i) => (
              <CategoryRow
                key={category.id}
                category={category}
                first={i === 0}
                last={i === list.length - 1}
                busy={update.isPending || reorder.isPending}
                onMove={(direction) => move(i, direction)}
                onSave={(changes) => {
                  setMessage(null);
                  update.mutate({ id: category.id, ...changes });
                }}
              />
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
