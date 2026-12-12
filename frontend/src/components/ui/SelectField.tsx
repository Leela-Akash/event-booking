interface SelectFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  error?: string;
}

/** A labelled drop-down with its error wired to it. Skeleton: a bare select. */
export function SelectField({ name, value, onChange, options }: SelectFieldProps) {
  return (
    <select name={name} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
