import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ConfirmSheetProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'neutral';
  onConfirm(): void;
  onCancel(): void;
}

/** iOS-style bottom sheet used to confirm remote commands. */
export function ConfirmSheet({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancelRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="sheet-backdrop" onClick={onCancel}>
      <div
        className="sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet__grabber" aria-hidden="true" />
        <h2 id="sheet-title" className="sheet__title">
          {title}
        </h2>
        {children && <div className="sheet__body">{children}</div>}
        <div className="sheet__actions">
          <button className={`btn btn--${tone === 'primary' ? 'primary' : 'secondary'} btn--block`} onClick={onConfirm}>
            {confirmLabel}
          </button>
          <button ref={cancelRef} className="btn btn--ghost btn--block" onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
    ,document.body,
  );
}
