import type { PatternKind } from '../components/brand/patterns';
import type { EventCategory } from '../services/types';

interface CategoryStyle {
  /** The name shown to people. */
  label: string;
  /** The dye of the poster header, as a CSS colour. */
  color: string;
  /** The block-print motif printed on it. */
  pattern: PatternKind;
}

/** Every category has its own dye and motif, so a page of events reads as a wall of posters. */
export const CATEGORY_STYLE: Record<EventCategory, CategoryStyle> = {
  CONCERT: { label: 'Concert', color: 'var(--color-sindoor)', pattern: 'buta' },
  CONFERENCE: { label: 'Conference', color: 'var(--color-neel)', pattern: 'kolam' },
  SPORTS: { label: 'Sports', color: 'var(--color-peacock)', pattern: 'bagru' },
  THEATRE: { label: 'Theatre', color: 'var(--color-maroon)', pattern: 'jaal' },
  FESTIVAL: { label: 'Festival', color: 'var(--color-kesari)', pattern: 'surya' },
  OTHER: { label: 'Other', color: 'var(--color-stone)', pattern: 'lotus' },
};
