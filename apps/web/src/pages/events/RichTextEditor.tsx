import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useState } from 'react';
import { Button, FormMessage } from '../../components/ui/index.ts';

interface RichTextEditorProps {
  label: string;
  initialHtml: string;
  onSave: (html: string) => Promise<unknown>;
  onCancel: () => void;
  /** The save button's text; "Save" by default. */
  saveLabel?: string;
}

const toolKey = (on: boolean) =>
  `focus-ring key-face h-11 min-w-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase ${on ? 'text-accent-text' : 'text-text'}`;

/**
 * Rich-text editing for event documentation and guidelines (TR-2.9). It offers
 * only what the server keeps after sanitizing (TR-5.15): headings, emphasis,
 * lists, quotes and links. Loaded on demand, since only event managers use it.
 */
export function RichTextEditor({
  label,
  initialHtml,
  onSave,
  onCancel,
  saveLabel = 'Save',
}: RichTextEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          protocols: ['mailto', 'tel'],
          HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null },
        },
      }),
    ],
    content: initialHtml,
    immediatelyRender: true,
    // The page's CSP refuses injected <style> elements; the styles are in app.css.
    injectCSS: false,
    editorProps: {
      attributes: {
        class: 'rich-text focus-ring min-h-60 bg-lcd p-4 rounded border border-line',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
    },
  });
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      link: e.isActive('link'),
    }),
  });

  const chain = () => editor.chain().focus();
  const setLink = () => {
    const current = editor.getAttributes('link').href as string | undefined;
    const href = window.prompt('Link address (https://…)', current ?? 'https://');
    if (href === null) return;
    if (href.trim() === '' || href.trim() === 'https://') chain().unsetLink().run();
    else chain().extendMarkRange('link').setLink({ href: href.trim() }).run();
  };

  const tools: { label: string; on: boolean; run: () => void }[] = [
    { label: 'Heading', on: active.h2, run: () => chain().toggleHeading({ level: 2 }).run() },
    { label: 'Subheading', on: active.h3, run: () => chain().toggleHeading({ level: 3 }).run() },
    { label: 'Bold', on: active.bold, run: () => chain().toggleBold().run() },
    { label: 'Italic', on: active.italic, run: () => chain().toggleItalic().run() },
    { label: 'Bullets', on: active.bullet, run: () => chain().toggleBulletList().run() },
    { label: 'Numbered', on: active.ordered, run: () => chain().toggleOrderedList().run() },
    { label: 'Quote', on: active.quote, run: () => chain().toggleBlockquote().run() },
    { label: 'Link', on: active.link, run: setLink },
  ];

  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <div role="toolbar" aria-label={`${label} formatting`} className="flex flex-wrap gap-1.5">
        {tools.map((tool) => (
          <button
            key={tool.label}
            type="button"
            aria-pressed={tool.on}
            className={toolKey(tool.on)}
            onClick={tool.run}
          >
            {tool.label}
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={saving}
          onClick={async () => {
            setError(null);
            setSaving(true);
            try {
              await onSave(editor.getHTML());
            } catch {
              setError('The text could not be saved. Try again.');
              setSaving(false);
            }
          }}
        >
          {saveLabel}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
