import { useEffect } from "react";
import { IconX } from "./Icons";

export interface ToastItem {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface Props {
  toast: ToastItem | null;
  onDismiss: () => void;
  durationMs?: number;
}

export default function Toast({ toast, onDismiss, durationMs = 4500 }: Props) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, durationMs, onDismiss]);

  if (!toast) return null;

  return (
    <div className="toast" role="status" aria-live="polite">
      <span className="toast-message">{toast.message}</span>
      {toast.actionLabel && toast.onAction ? (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.onAction?.();
            onDismiss();
          }}
        >
          {toast.actionLabel}
        </button>
      ) : null}
      <button
        type="button"
        className="toast-close"
        onClick={onDismiss}
        aria-label="Закрыть уведомление"
      >
        <IconX size={14} />
      </button>
    </div>
  );
}
