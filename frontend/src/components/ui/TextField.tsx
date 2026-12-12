import { useId } from 'react';
import { Icon } from '../brand/Icon';

interface TextFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'date' | 'datetime-local';
  /** A message about this field; marks it invalid and is tied to it for screen readers. */
  error?: string;
  /** Help that is always shown. */
  hint?: string;
  autoComplete?: string;
}

/** A labelled text input with its hint and error wired to it. */
export function TextField({
  label,
  name,
  value,
  onChange,
  type = 'text',
  error,
  hint,
  autoComplete,
}: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field__input"
        name={name}
        type={type}
        value={value}
        autoComplete={autoComplete}
        // An address is not prose: no capital at the start, no red squiggle under it.
        autoCapitalize={type === 'email' ? 'none' : undefined}
        spellCheck={type === 'email' ? false : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {/* Always in the page, empty until there is something to say: a live region that arrives
          together with its text is not announced, and the cursor may already be in this field. */}
      <div id={errorId} className="field__error-slot" aria-live="polite">
        {error ? (
          <p className="field__error">
            <Icon name="alert" size={15} />
            {error}
          </p>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
