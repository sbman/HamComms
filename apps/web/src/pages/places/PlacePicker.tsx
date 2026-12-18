import { OSM_ATTRIBUTION, type PlaceMatch } from '@hamcomms/shared';
import type { UseMutationResult } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, DisplayField } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';

/**
 * Text, looked up when asked (never while typing, TR-2.14), then chosen from
 * the matches. Shows OpenStreetMap's attribution with the results (TR-13.6).
 */
export function PlacePicker({
  label,
  hint,
  buttonLabel = 'Look up',
  lookup,
  onChoose,
}: {
  label: string;
  hint?: string;
  buttonLabel?: string;
  lookup: UseMutationResult<PlaceMatch[], Error, string>;
  onChoose: (place: PlaceMatch) => void;
}) {
  const [text, setText] = useState('');
  const [matches, setMatches] = useState<PlaceMatch[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const listId = useId();

  const find = () => {
    setNote(null);
    setMatches(null);
    if (text.trim().length < 3) {
      setNote('Enter at least 3 characters: a town, or a postal code with its country.');
      return;
    }
    lookup.mutate(text.trim(), {
      onSuccess: (places) => {
        setMatches(places);
        if (places.length === 0) setNote('Nothing matched. Try other words.');
      },
      onError: (e) => setNote(e instanceof ApiError ? e.message : 'The lookup didn’t work.'),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <DisplayField
            label={label}
            hint={hint}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                find();
              }
            }}
          />
        </div>
        <Button variant="secondary" disabled={lookup.isPending} onClick={find}>
          {lookup.isPending ? 'Looking up…' : buttonLabel}
        </Button>
      </div>
      {note && (
        <p role="status" className="text-sm text-text-soft">
          {note}
        </p>
      )}
      {matches && matches.length > 0 && (
        <div className="flex flex-col gap-2">
          <ul id={listId} aria-label="Places found" className="flex flex-col gap-2">
            {matches.map((place, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="focus-ring key-face w-full px-4 py-3 text-left"
                  onClick={() => {
                    setMatches(null);
                    setText('');
                    onChoose(place);
                  }}
                >
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-soft">{OSM_ATTRIBUTION}</p>
        </div>
      )}
    </div>
  );
}
