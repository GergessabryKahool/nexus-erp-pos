'use client';

import { useEffect, useRef } from 'react';

type DialogEntry = { element: HTMLElement };
const openDialogs: DialogEntry[] = [];
let previousBodyOverflow = '';
const focusable = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Pair the returned ref with role="dialog", aria-modal and an accessible name. */
export function useDialogAccessibility<T extends HTMLElement = HTMLDivElement>(open: boolean, onClose: () => void, options?: { initialFocus?: string }) {
  const dialogRef = useRef<T>(null);
  const closeRef = useRef(onClose);
  const optionsRef = useRef(options);
  closeRef.current = onClose;
  optionsRef.current = options;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previousFocus = document.activeElement;
    const entry = { element: dialog };
    if (!openDialogs.length) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogs.push(entry);
    const isTopmost = () => openDialogs.at(-1) === entry;
    const controls = () => [...dialog.querySelectorAll<HTMLElement>(focusable)].filter(element => !element.matches(':disabled') && element.getClientRects().length > 0 && !element.closest('[inert], [aria-hidden="true"]'));
    const frame = requestAnimationFrame(() => {
      if (!isTopmost()) return;
      const preferred = optionsRef.current?.initialFocus ? dialog.querySelector<HTMLElement>(optionsRef.current.initialFocus) : dialog.querySelector<HTMLElement>('[data-dialog-initial-focus]');
      (preferred || controls()[0] || dialog).focus({ preventScroll: true });
    });
    const keyboard = (event: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        closeRef.current();
      } else if (event.key === 'Tab') {
        const items = controls(), first = items[0], last = items.at(-1);
        if (!first || !last) { event.preventDefault(); dialog.focus(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { event.preventDefault(); first.focus(); }
      }
    };
    const keepFocus = (event: FocusEvent) => {
      if (isTopmost() && event.target instanceof Node && !dialog.contains(event.target)) dialog.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('focusin', keepFocus);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keyboard, true);
      document.removeEventListener('focusin', keepFocus);
      const index = openDialogs.indexOf(entry);
      if (index !== -1) openDialogs.splice(index, 1);
      if (!openDialogs.length) document.body.style.overflow = previousBodyOverflow;
      const parent = openDialogs.at(-1)?.element;
      if (previousFocus instanceof HTMLElement && previousFocus !== document.body && previousFocus.isConnected && (!parent || parent.contains(previousFocus))) previousFocus.focus({ preventScroll: true });
      else parent?.focus({ preventScroll: true });
    };
  }, [open]);
  return dialogRef;
}
