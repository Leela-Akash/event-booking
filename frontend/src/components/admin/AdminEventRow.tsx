import type { ApiEvent } from '../../services/types';

interface AdminEventRowProps {
  event: ApiEvent;
  /** The page opens the edit dialog, and puts the cursor back on the button that asked. */
  onEdit: (event: ApiEvent) => void;
  onAddSeats: (event: ApiEvent) => void;
  /** Called once the server has deleted the event. */
  onDeleted: (event: ApiEvent) => void;
  /** Called with the server's own words when the event is already gone. The page looks again. */
  onRefused: (message: string) => void;
}

/**
 * One event in the admin table: what it is, when, its price and seats, and the buttons to edit it,
 * add seats and delete it (after asking). Rendered inside a table body. Skeleton: renders nothing.
 */
export function AdminEventRow(props: AdminEventRowProps) {
  void props;
  return null;
}
