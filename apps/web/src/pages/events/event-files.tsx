import type { EventDetail } from '@hamcomms/shared';
import { useRef, useState } from 'react';
import { FormMessage, Panel } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { formatFileSize } from '../../lib/format.ts';
import { useEventChange, useEventFiles } from '../../lib/events.ts';
import { Section } from './event-parts.tsx';

const smallKey =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/** Files attached to the documentation (FR-4.7): downloaded only through the API (TR-7.4). */
export function EventFilesSection({ event }: { event: EventDetail }) {
  const files = useEventFiles(event.id);
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const upload = useEventChange(event.id, (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return api(`/api/v1/events/${event.id}/files`, { method: 'POST', body });
  });
  const remove = useEventChange(event.id, (id: string) =>
    api(`/api/v1/events/${event.id}/files/${id}`, { method: 'DELETE' }),
  );
  const fail = (e: unknown) =>
    setMessage({
      tone: 'error',
      text: e instanceof ApiError ? e.message : 'The file could not be saved.',
    });

  return (
    <Section title="Files">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {files.isPending ? null : files.isError ? (
        <p className="text-alert">Couldn't load the files.</p>
      ) : files.data.length === 0 ? (
        <p className="text-text-soft">No files attached.</p>
      ) : (
        <ul aria-label="Files" className="flex flex-col gap-2">
          {files.data.map((file) => (
            <Panel variant="item" as="li" key={file.id}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <a
                    className="focus-ring break-words text-accent-text underline"
                    href={`/api/v1/events/${event.id}/files/${file.id}`}
                    download={file.name}
                  >
                    {file.name}
                  </a>
                  <p className="font-readout text-sm text-text-soft">
                    {formatFileSize(file.sizeBytes)}
                    {file.uploadedBy && ` · ${file.uploadedBy}`}
                  </p>
                </div>
                {event.permissions.manage && (
                  <button
                    type="button"
                    className={`${smallKey} border-alert text-alert`}
                    onClick={() => {
                      setMessage(null);
                      if (window.confirm(`Remove ${file.name}?`))
                        remove.mutate(file.id, { onError: fail });
                    }}
                  >
                    Remove <span className="sr-only">{file.name}</span>
                  </button>
                )}
              </div>
            </Panel>
          ))}
        </ul>
      )}
      {event.permissions.manage && (
        <div className="flex flex-col gap-2">
          <label htmlFor="event-file" className="label-caps">
            Attach a file
          </label>
          <input
            ref={input}
            id="event-file"
            type="file"
            aria-describedby="event-file-hint"
            className="focus-ring max-w-full text-text file:mr-3 file:h-11 file:rounded file:border file:border-accent-text file:bg-transparent file:px-4 file:font-display file:text-xs file:font-semibold file:tracking-[0.1em] file:text-accent-text file:uppercase"
            accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv,.md,.docx,.xlsx,.pptx,.odt,.ods,.odp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setMessage(null);
              upload.mutate(file, {
                onSuccess: () => setMessage({ tone: 'success', text: `${file.name} attached.` }),
                onError: fail,
                onSettled: () => {
                  if (input.current) input.current.value = '';
                },
              });
            }}
          />
          <p id="event-file-hint" className="text-sm text-text-soft">
            PDF, images, plain text, or Word, Excel, PowerPoint and OpenDocument files.
          </p>
          {upload.isPending && <p role="status">Uploading…</p>}
        </div>
      )}
    </Section>
  );
}
