/**
 * @fileoverview Keyboard focus helpers for modal overlays.
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** Focusable descendants of `root`, in DOM order. */
export function listFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((el) => {
    if (el.closest('[inert]') != null) {
      return false;
    }
    if (el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    return el.tabIndex !== -1;
  });
}

/**
 * Keep Tab / Shift+Tab inside `root`. Call from a keydown listener while the
 * overlay is open.
 */
export function trapTabKey(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== 'Tab') {
    return;
  }

  const nodes = listFocusable(root);
  if (nodes.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }

  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  const outside = !(active instanceof Node) || !root.contains(active);

  if (event.shiftKey) {
    if (active === first || active === root || outside) {
      event.preventDefault();
      last.focus();
    }
    return;
  }

  if (active === last || active === root || outside) {
    event.preventDefault();
    first.focus();
  }
}
