import { useRef, useState, type FormEvent } from 'react';
import { CATEGORY_STYLE } from '../../lib/categories';
import {
  EMPTY_FILTERS,
  FILTER_FIELDS,
  filtersToSearchParams,
  validateEventFilters,
  type EventFilters,
  type FilterField,
} from '../../lib/eventFilters';
import { useFocusRequest } from '../../lib/useFocusRequest';
import type { FieldErrors } from '../../lib/validation';
import { EVENT_CATEGORIES, type EventCategory } from '../../services/types';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/SelectField';
import { TextField } from '../ui/TextField';

interface EventFilterBarProps {
  /** What is applied now (from the address). The form starts from it and follows it. */
  applied: EventFilters;
  onApply: (next: EventFilters) => void;
  onReset: () => void;
}

const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  ...EVENT_CATEGORIES.map((value) => ({ value, label: CATEGORY_STYLE[value].label })),
];

/** The same filters, whatever page they are on: turning the page must not wipe what is half typed. */
const appliedKey = (filters: EventFilters) =>
  filtersToSearchParams({ ...filters, page: 1 }).toString();

/** The search form: name, category, dates, prices. Nothing is sent until Search is pressed. */
export function EventFilterBar({ applied, onApply, onReset }: EventFilterBarProps) {
  const form = useRef<HTMLFormElement>(null);
  const focusField = useFocusRequest(form);
  const [draft, setDraft] = useState<EventFilters>(applied);
  const [errors, setErrors] = useState<FieldErrors<FilterField>>({});

  // When the address changes the filters (a reset, a link, the back button), the form follows.
  const key = appliedKey(applied);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setDraft(applied);
    setErrors({});
  }

  const set = <Field extends FilterField>(field: Field, value: EventFilters[Field]) =>
    setDraft((current) => ({ ...current, [field]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateEventFilters(draft);
    setErrors(found);
    const first = FILTER_FIELDS.find((field) => found[field] !== undefined);
    if (first) {
      focusField(first);
      return;
    }
    onApply({ ...draft, page: 1 });
  }

  function reset() {
    setDraft(EMPTY_FILTERS);
    setErrors({});
    onReset();
  }

  return (
    <form
      ref={form}
      role="search"
      aria-label="Find events"
      className="filters"
      noValidate
      onSubmit={submit}
    >
      <TextField
        label="Event name"
        name="name"
        value={draft.name}
        onChange={(value) => set('name', value)}
        error={errors.name}
      />
      <SelectField
        label="Category"
        name="category"
        value={draft.category}
        options={CATEGORY_OPTIONS}
        onChange={(value) => set('category', value as EventCategory | '')}
        error={errors.category}
      />
      <TextField
        label="From date"
        name="from"
        type="date"
        value={draft.from}
        onChange={(value) => set('from', value)}
        error={errors.from}
      />
      <TextField
        label="To date"
        name="to"
        type="date"
        value={draft.to}
        onChange={(value) => set('to', value)}
        error={errors.to}
      />
      <TextField
        label="Minimum price (₹)"
        name="minPrice"
        value={draft.minPrice}
        onChange={(value) => set('minPrice', value)}
        error={errors.minPrice}
      />
      <TextField
        label="Maximum price (₹)"
        name="maxPrice"
        value={draft.maxPrice}
        onChange={(value) => set('maxPrice', value)}
        error={errors.maxPrice}
      />
      <div className="filters__actions">
        <Button type="submit">Search</Button>
        <Button type="button" variant="secondary" onClick={reset}>
          Reset
        </Button>
      </div>
    </form>
  );
}
