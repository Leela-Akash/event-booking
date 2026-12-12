import { useId } from 'react';
import { Icon } from '../brand/Icon';

interface SelectFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  /** A message about this field; marks it invalid and is tied to it for screen readers. */
  error?: string;
}

/** A labelled drop-down, printed like the text fields, with its error wired to it. */
export function SelectField({ label, name, value, onChange, options, error }: SelectFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="field__input field__select"
        name={name}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <div id={errorId} className="field__error-slot" aria-live="polite">
        {error ? (
          <p className="field__error">
            <Icon name="alert" size={15} />
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
