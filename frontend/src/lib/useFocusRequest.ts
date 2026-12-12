import { useCallback, useEffect, useState, type RefObject } from 'react';

/**
 * Lets a form ask for the cursor to move to one of its fields, by name. The move happens after the
 * page has drawn the new messages, so a screen reader reads the field with the message already
 * attached. It is only done when asked for (after a failed submit), never because a message changed
 * while someone was typing.
 */
export function useFocusRequest(form: RefObject<HTMLFormElement | null>): (field: string) => void {
  const [target, setTarget] = useState<{ field: string } | null>(null);

  useEffect(() => {
    if (!target) return;
    const element = form.current?.elements.namedItem(target.field);
    if (element instanceof HTMLElement) element.focus();
  }, [target, form]);

  return useCallback((field: string) => setTarget({ field }), []);
}
