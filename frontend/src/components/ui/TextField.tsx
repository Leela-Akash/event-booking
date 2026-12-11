import type { Ref } from 'react';

interface TextFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email';
  /** A message about this field; marks it invalid and is tied to it for screen readers. */
  error?: string;
  /** Help that is always shown. */
  hint?: string;
  autoComplete?: string;
  inputRef?: Ref<HTMLInputElement>;
}

/** A labelled text input with its hint and error wired to it. Skeleton: a bare input. */
export function TextField({ name, value, onChange, type = 'text', inputRef }: TextFieldProps) {
  return (
    <input
      name={name}
      type={type}
      value={value}
      ref={inputRef}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
