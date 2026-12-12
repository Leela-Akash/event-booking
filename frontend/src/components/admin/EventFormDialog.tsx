import type { ApiEvent } from '../../services/types';

interface EventFormDialogProps {
  /** The event to edit, filled in. Without one the form creates a new event. */
  event?: ApiEvent;
  /** Called when the dialog should go away: Cancel or Escape. */
  onClose: () => void;
  /** Called once with the event as the server saved it. The page closes the dialog. */
  onSaved: (event: ApiEvent) => void;
  /** Called with the server's own words when the event being edited is gone. The page looks again. */
  onRefused: (message: string) => void;
}

/**
 * The dialog for creating or editing an event: the fields checked in the browser with the backend's
 * own wording, then sent, with what the server says put beside the field it is about. Skeleton:
 * renders nothing.
 */
export function EventFormDialog(props: EventFormDialogProps) {
  void props;
  return null;
}
