import type { EventFilters, FilterField } from '../../lib/eventFilters';

interface EventFilterBarProps {
  /** What is applied now (from the address). The form starts from it and is reset to it. */
  applied: EventFilters;
  onApply: (next: EventFilters) => void;
  onReset: () => void;
  errors?: Partial<Record<FilterField, string>>;
}

/** The search form: name, category, dates, prices. Skeleton: renders nothing. */
export function EventFilterBar(props: EventFilterBarProps) {
  void props;
  return null;
}
