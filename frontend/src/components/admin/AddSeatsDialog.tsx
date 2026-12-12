import type { ApiEvent } from '../../services/types';

interface AddSeatsDialogProps {
  event: ApiEvent;
  onClose: () => void;
  /** Called once with the event as the server returned it, with its new seat counts. */
  onSaved: (event: ApiEvent) => void;
  /** Called with the server's own words when the event has started or is gone. The page looks again. */
  onRefused: (message: string) => void;
}

/** The dialog for adding seats to an event. Skeleton: renders nothing. */
export function AddSeatsDialog(props: AddSeatsDialogProps) {
  void props;
  return null;
}
