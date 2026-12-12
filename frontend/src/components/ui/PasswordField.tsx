import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../brand/Icon';

interface PasswordFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  autoComplete?: 'current-password' | 'new-password';
  /** Shown under the field and read out with it, such as a checklist of the rules. */
  children?: ReactNode;
}

/** A TextField for a password, with a button to show or hide what was typed. */
export function PasswordField({
  label,
  name,
  value,
  onChange,
  error,
  hint,
  autoComplete,
  children,
}: PasswordFieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const extraId = `${id}-extra`;
  const describedBy = [error ? errorId : null, children ? extraId : null, hint ? hintId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="field__control">
        <input
          id={id}
          className="field__input field__input--with-button"
          name={name}
          type={shown ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="field__toggle"
          aria-pressed={shown}
          aria-label={shown ? 'Hide password' : 'Show password'}
          onClick={() => setShown((current) => !current)}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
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
      {children ? (
        <div id={extraId} className="field__extra">
          {children}
        </div>
      ) : null}
      {hint ? (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
