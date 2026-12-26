'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const TOAST_MS = 5000;

/**
 * Fixed bottom toast for short-lived actions (e.g. remove + Undo).
 */
export function ActionToast({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismissRef.current();
    }, TOAST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [message]);

  if (!mounted) {
    return null;
  }

  return createPortal(
    <div
      role="status"
      className="action-toast pointer-events-auto fixed inset-x-0 z-[var(--z-toast)] flex justify-center px-4"
    >
      <div className="overlay-surface flex max-w-md items-center gap-4 px-4 py-3 text-sm text-foreground">
        <p className="min-w-0 flex-1">{message}</p>
        {actionLabel != null && onAction != null ? (
          <button
            type="button"
            className="btn btn-ghost shrink-0"
            onClick={() => {
              onAction();
              onDismiss();
            }}
          >
            {actionLabel}
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
