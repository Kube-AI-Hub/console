import * as React from 'react';

/**
 * Keep wheel and touch scrolling working inside a portalled popup that lives in a
 * Radix Dialog.
 *
 * Why this exists: Radix Dialog locks page scrolling with `react-remove-scroll`,
 * which listens for `wheel`/`touchmove` on `document` in the **capture** phase and
 * calls `preventDefault` for anything it decides is "outside" the dialog. A Select,
 * Popover or AutoComplete portal renders into `document.body`, which *is* outside —
 * so the list rendered, had `overflow: auto`, had a real `scrollHeight > clientHeight`,
 * and still could not be scrolled by the wheel: the event never reached it. Measured
 * on the add-cluster dialog (2026-11-17) and again on the taint editor's key
 * suggestions (2026-11-22): `scrollTop` stayed 0 while the list was 240px of a 469px
 * scroll height, and `defaultPrevented` was `true` on every wheel event.
 *
 * The fix is a capture-phase listener on the popup itself that stops the event from
 * reaching the document listener. It runs before the document's capture handler
 * (capture goes outermost-in, but the popup is inside the document's subtree, so its
 * capture handler runs first), and it only fires when the lock is actually engaged —
 * outside a modal the popup keeps normal bubbling behaviour, so a page's own wheel
 * handling is unaffected.
 *
 * Keyboard scrolling is untouched: Radix's own typeahead/arrow handling runs on the
 * content element and does not depend on this.
 *
 * Returns a callback ref. A callback rather than a ref object because Radix's
 * `Content` types its `ref` as `Ref<HTMLDivElement>` (non-nullable), which a
 * `RefObject<T | null>` does not satisfy; it also gives the effect a definite
 * element to attach to.
 */
export function useScrollLockShield<T extends HTMLElement>(): (element: T | null) => void {
  const cleanup = React.useRef<(() => void) | null>(null);

  return React.useCallback((element: T | null) => {
    cleanup.current?.();
    cleanup.current = null;
    if (!element) return;

    /*
     * `data-scroll-locked` is what `react-remove-scroll` sets on `<body>` while a
     * modal is open. Checking it per event (not once on mount) keeps the shield
     * inert in a popup opened outside any dialog, and correct if the dialog closes
     * while the list is still open.
     */
    const stop = (event: Event): void => {
      if (document.body.hasAttribute('data-scroll-locked')) event.stopPropagation();
    };
    // `passive: true` is deliberate: this listener never calls preventDefault, it
    // only stops propagation, so there is nothing to wait for.
    element.addEventListener('wheel', stop, { capture: true, passive: true });
    element.addEventListener('touchmove', stop, { capture: true, passive: true });
    cleanup.current = () => {
      element.removeEventListener('wheel', stop, { capture: true });
      element.removeEventListener('touchmove', stop, { capture: true });
    };
  }, []);
}
