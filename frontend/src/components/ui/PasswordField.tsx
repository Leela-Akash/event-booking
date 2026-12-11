import type { Ref } from 'react';

interface PasswordFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  autoComplete?: 'current-password' | 'new-password';
  inputRef?: Ref<HTMLInputElement>;
}

/** A TextField for a password, with a button to show or hide it. Skeleton: a bare input. */
export function PasswordField({ name, value, onChange, inputRef }: PasswordFieldProps) {
  return (
    <input
      name={name}
      type="password"
      value={value}
      ref={inputRef}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
