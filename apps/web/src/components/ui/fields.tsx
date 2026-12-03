import { useId, type ComponentProps, type ReactNode } from 'react';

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
