import { gearItemName } from '@hamcomms/shared';
import { useState } from 'react';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
import { useDeleteGear, useGear, useGearCategories, useSaveGear } from '../../lib/profile.ts';
import { GearCard, GearForm } from './gear-parts.tsx';

const action =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/** Your gear: what you own and could bring to an event (FR-8.1–8.4). */
export function GearPage() {
  const gear = useGear();
  const categories = useGearCategories();
  const save = useSaveGear();
  const remove = useDeleteGear();
  // null: nothing open; 'new': the add form; otherwise the id being edited.
  const [editing, setEditing] = useState<string | null>(null);

  if (gear.isPending || categories.isPending) return <LoadingState />;
  if (gear.isError || categories.isError) {
    return <ErrorState message="Couldn't load your gear." onRetry={() => void gear.refetch()} />;
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <p className="text-text-soft">
        List the equipment you own and could bring. When you ask to work an event, you'll pick which
        of these you can bring.
      </p>

      {editing === 'new' ? (
        <Panel as="div">
          <GearForm
            categories={categories.data}
            onSave={(item) => save.mutateAsync({ item }).then(() => setEditing(null))}
            onCancel={() => setEditing(null)}
          />
        </Panel>
      ) : (
        <div>
          <Button onClick={() => setEditing('new')}>Add gear</Button>
        </div>
      )}

      {gear.data.length === 0 ? (
        <EmptyState title="No gear yet">
          Add your radios, antennas, power and field equipment.
        </EmptyState>
      ) : (
        <Panel as="div">
          <ul aria-label="My gear" className="flex flex-col gap-3">
            {gear.data.map((item) =>
              editing === item.id ? (
                <Panel key={item.id} variant="item" as="li">
                  <GearForm
                    categories={categories.data}
                    item={item}
                    onSave={(changes) =>
                      save.mutateAsync({ id: item.id, item: changes }).then(() => setEditing(null))
                    }
                    onCancel={() => setEditing(null)}
                  />
                </Panel>
              ) : (
                <GearCard
                  key={item.id}
                  item={item}
                  actions={
                    <>
                      <button
                        type="button"
                        className={`${action} border-accent-text text-accent-text`}
                        onClick={() => setEditing(item.id)}
                      >
                        Edit <span className="sr-only">{gearItemName(item)}</span>
                      </button>
                      <button
                        type="button"
                        className={`${action} border-alert text-alert`}
                        disabled={remove.isPending}
                        onClick={() =>
                          window.confirm(`Remove “${gearItemName(item)}” from your gear?`) &&
                          remove.mutate(item.id)
                        }
                      >
                        Remove <span className="sr-only">{gearItemName(item)}</span>
                      </button>
                    </>
                  }
                />
              ),
            )}
          </ul>
        </Panel>
      )}
    </div>
  );
}
