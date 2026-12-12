import { useEffect, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Everything else on the page is put out of reach while a dialog is open, and given back after. */
export function useModalBackdrop(layer: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const own = layer.current;
    const others = Array.from(document.body.children).filter(
      (element): element is HTMLElement => element instanceof HTMLElement && element !== own,
    );
    const before = others.map((element) => ({
      element,
      hidden: element.getAttribute('aria-hidden'),
      inert: element.hasAttribute('inert'),
    }));
    for (const element of others) {
      element.setAttribute('aria-hidden', 'true');
      element.setAttribute('inert', '');
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      for (const { element, hidden, inert } of before) {
        if (hidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', hidden);
        if (!inert) element.removeAttribute('inert');
      }
    };
  }, [layer]);
}

/**
 * Escape and Tab for a dialog, read on the page and not on a control, so they work wherever the
 * cursor is. Escape asks to close unless a request is on its way; Tab wraps inside the panel.
 */
export function useDialogKeys(
  panel: RefObject<HTMLElement | null>,
  busy: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    function onKeyDown(keyboard: KeyboardEvent) {
      if (keyboard.key === 'Escape') {
        if (!busy) {
          keyboard.preventDefault();
          onClose();
        }
        return;
      }
      if (keyboard.key !== 'Tab' || !panel.current) return;
      const stops = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) {
        keyboard.preventDefault();
        return;
      }
      const here = stops.indexOf(document.activeElement as HTMLElement);
      if (keyboard.shiftKey && here <= 0) {
        keyboard.preventDefault();
        last.focus();
      } else if (!keyboard.shiftKey && (here === -1 || here === stops.length - 1)) {
        keyboard.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [panel, busy, onClose]);
}
