import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Led } from './Led.tsx';

interface FieldFrameProps {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}

/** Label above, hint and error below; errors are announced to screen readers (TR-9.4). */
function FieldFrame({ id, label, hint, error, children }: FieldFrameProps) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="label-caps">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-text-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id: string, hint: unknown, error: unknown): string | undefined {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
}

const WINDOW =
  'focus-ring w-full rounded border border-b-2 bg-lcd px-3.5 disabled:cursor-not-allowed disabled:opacity-50';
const WINDOW_BORDER = (error?: string) =>
  error ? 'border-alert' : 'border-line border-b-accent-fill';

interface DisplayFieldProps extends ComponentProps<'input'> {
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Large readout styling, e.g. for callsigns. */
  readout?: boolean;
}

/** Text input styled as an LCD window (Style Guide §6.5). Works with react-hook-form's register(). */
export function DisplayField({
  label,
  hint,
  error,
  readout,
  id,
  className = '',
  ...props
}: DisplayFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldFrame id={inputId} label={label} hint={hint} error={error}>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, hint, error)}
        className={`${WINDOW} ${WINDOW_BORDER(error)} h-12 ${
          readout
            ? 'readout-glow font-readout text-2xl tracking-[0.12em] text-accent-text'
            : 'text-base text-text'
        } ${className}`}
        {...props}
      />
    </FieldFrame>
  );
}

/**
 * A password input with a Show key (FR-2.10, Style Guide §6.5). The key is a
 * toggle button: its name stays "Show password" and `aria-pressed` says
 * whether the password is visible; its LED lights while it is. The password
 * is hidden again when its form is sent, before anything reads the form.
 */
export function PasswordField({
  label,
  hint,
  error,
  id,
  className = '',
  ref,
  ...props
}: Omit<DisplayFieldProps, 'type' | 'readout'>) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => {
      if (input.current) input.current.type = 'password';
      setShown(false);
    };
    form.addEventListener('submit', hide, { capture: true });
    return () => form.removeEventListener('submit', hide, { capture: true });
  }, []);

  return (
    <FieldFrame id={inputId} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          id={inputId}
          ref={(node) => {
            input.current = node;
            if (typeof ref === 'function') ref(node);
            else if (ref) ref.current = node;
          }}
          type={shown ? 'text' : 'password'}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, hint, error)}
          className={`${WINDOW} ${WINDOW_BORDER(error)} h-12 pr-28 text-base text-text ${className}`}
          {...props}
        />
        <button
          type="button"
          aria-pressed={shown}
          aria-controls={inputId}
          disabled={props.disabled}
          onClick={() => setShown((s) => !s)}
          className="focus-ring key-face absolute top-1 right-1 flex h-10 items-center gap-2 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase"
        >
          <Led on={shown} />
          Show <span className="sr-only">password</span>
        </button>
      </div>
    </FieldFrame>
  );
}

/** Callsign entry: readout font, upper case as you type (FR-7.2). */
export function CallsignInput({ onChange, ...props }: Omit<DisplayFieldProps, 'readout'>) {
  return (
    <DisplayField
      readout
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
      maxLength={12}
      onChange={(event) => {
        event.target.value = event.target.value.toUpperCase();
        onChange?.(event);
      }}
      {...props}
    />
  );
}

interface SelectProps extends ComponentProps<'select'> {
  label: string;
  options: { value: string; label: string }[];
  hint?: ReactNode;
  error?: string;
}

/** Native select in a display window: accessible on every device without extra work. */
export function Select({ label, options, hint, error, id, className = '', ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <FieldFrame id={selectId} label={label} hint={hint} error={error}>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(selectId, hint, error)}
        className={`${WINDOW} ${WINDOW_BORDER(error)} h-12 text-base text-text ${className}`}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}

interface TextAreaFieldProps extends ComponentProps<'textarea'> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

/** Multi-line text in a display window, e.g. a mailing address or notes. */
export function TextAreaField({
  label,
  hint,
  error,
  id,
  className = '',
  rows = 3,
  ...props
}: TextAreaFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldFrame id={fieldId} label={label} hint={hint} error={error}>
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={`${WINDOW} ${WINDOW_BORDER(error)} py-2.5 text-base text-text ${className}`}
        {...props}
      />
    </FieldFrame>
  );
}
