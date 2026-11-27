import { KeyboardEvent, RefObject, useLayoutEffect, useRef } from "react";

/** Drawer scrolling is separate from link selection and passage navigation. */
export function useDrawerKeyboard(
  open: boolean,
  drawerRef: RefObject<HTMLDivElement>,
  contentRef: RefObject<HTMLDivElement>,
  openerRef: RefObject<HTMLButtonElement>,
  onClose: () => void,
) {
  const restoreFocus = useRef(true);

  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!open || !drawer) return;
    restoreFocus.current = true;
    drawer.focus({ preventScroll: true });
    const keepFocusInside = (event: FocusEvent) => {
      if (!drawer.contains(event.target as Node)) drawer.focus({ preventScroll: true });
    };
    document.addEventListener("focusin", keepFocusInside);
    return () => {
      document.removeEventListener("focusin", keepFocusInside);
      if (restoreFocus.current && openerRef.current?.isConnected) {
        openerRef.current.focus({ preventScroll: true });
      }
    };
  }, [open, drawerRef, openerRef]);

  const onNavigate = () => {
    // Destination rendering/verse navigation owns focus when following a link.
    restoreFocus.current = false;
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    const drawer = drawerRef.current;
    if (!open || !drawer) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "Tab") {
      const controls = Array.from(drawer.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
      ));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === drawer || document.activeElement === first)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === drawer || document.activeElement === last)) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable]')) return;
    const content = contentRef.current;
    if (!content) return;
    // Prevent scroll chaining even at the ends. Direct increments also handle
    // held keys without accumulating a queue of smooth-scroll animations.
    event.preventDefault();
    event.stopPropagation();
    const delta = event.key === "ArrowDown" ? 48 : -48;
    content.scrollTop = Math.max(0, Math.min(content.scrollHeight - content.clientHeight,
      content.scrollTop + delta));
  };

  return { onKeyDown, onNavigate };
}
