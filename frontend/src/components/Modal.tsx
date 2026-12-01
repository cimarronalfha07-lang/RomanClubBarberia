import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}
export function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
}: ModalProps) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => panel.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);
  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' };
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-2 sm:p-4"
      onClick={() => close.current()}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close.current();
          }
          if (e.key === 'Tab') {
            const fields = Array.from(
              panel.current?.querySelectorAll<HTMLElement>(
                'button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),[tabindex="0"]'
              ) || []
            ).filter((el) => el.getClientRects().length);
            const first = fields[0],
              last = fields[fields.length - 1];
            if (!first) {
              e.preventDefault();
              return;
            }
            if (
              e.shiftKey &&
              (document.activeElement === first ||
                document.activeElement === panel.current)
            ) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }}
        className={`card-dark flex max-h-[calc(100dvh-1rem)] w-full min-w-0 flex-col outline-none sm:max-h-[calc(100dvh-2rem)] ${widths[size]}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-2 sm:px-6 sm:py-3">
          <h3
            id={id}
            className="min-w-0 font-display text-lg font-semibold text-white sm:text-xl"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={() => close.current()}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white"
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
interface ConfirmProps {
  open: boolean;
  title?: string;
  message: string;
  confirmText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}
export function ConfirmDialog({
  open,
  title = 'Confirmar',
  message,
  confirmText = 'Eliminar',
  onConfirm,
  onCancel,
  loading,
}: ConfirmProps) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-red-300" />
        <p className="text-sm text-gray-400">{message}</p>
        <div className="form-actions mt-5">
          <button
            onClick={onCancel}
            className="min-h-11 rounded-full px-4 py-2 text-sm text-gray-300 hover:bg-white/5"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="min-h-11 rounded-full border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm text-red-300 disabled:opacity-50"
          >
            {loading ? 'Procesando…' : confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
}
