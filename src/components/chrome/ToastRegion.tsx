import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import type { ToastMessage } from '../../lib/types';
import { uniqueId } from '../../lib/utils';

export function ToastRegion() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<Omit<ToastMessage, 'id'>>).detail || { title: '提示' };
      const item: ToastMessage = {
        id: uniqueId('toast'),
        title: detail.title || '提示',
        message: detail.message,
        type: detail.type || 'info',
        duration: detail.duration ?? 3600,
      };
      setToasts((current) => [...current, item].slice(-3));
      if ((item.duration || 0) > 0) {
        window.setTimeout(
          () => setToasts((current) => current.filter((toast) => toast.id !== item.id)),
          item.duration,
        );
      }
    };
    window.addEventListener('pi-studio:toast', listener);
    return () => window.removeEventListener('pi-studio:toast', listener);
  }, []);
  const icons: Record<string, LucideIcon> = {
    success: CircleCheck,
    error: CircleAlert,
    warning: TriangleAlert,
    info: Info,
  };
  return (
    <div
      className="pointer-events-none fixed bottom-[18px] right-[18px] z-[1000] flex w-[min(360px,calc(100vw_-_36px))] flex-col gap-2"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((toast) => {
        const ToastIcon = icons[toast.type || 'info'];
        const stripeClass =
          toast.type === 'success'
            ? 'border-l-2 border-l-success'
            : toast.type === 'error'
              ? 'border-l-2 border-l-error'
              : toast.type === 'warning'
                ? 'border-l-2 border-l-warning'
                : 'border-l-2 border-l-accent';
        return (
          <div
            className={`pointer-events-auto grid grid-cols-[20px_1fr_auto] items-start gap-[9px] rounded-[12px] border border-line-hover bg-elevated px-3 py-[11px] text-secondary shadow-lg animate-[toastEnter_var(--duration)_var(--ease)] ${stripeClass} ${
              toast.type || 'info'
            }`}
            key={toast.id}
          >
            <span
              className={`${
                toast.type === 'success'
                  ? 'text-success'
                  : toast.type === 'error'
                    ? 'text-error'
                    : toast.type === 'warning'
                      ? 'text-warning'
                      : 'text-dim'
              }`}
            >
              <ToastIcon size={13} />
            </span>
            <span>
              <span className="text-[13px] font-medium text-primary">{toast.title}</span>
              {toast.message ? (
                <span className="mt-0.5 block text-[12px] leading-[1.45] text-dim">
                  {toast.message}
                </span>
              ) : null}
            </span>
            <button
              className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-0 bg-transparent p-0 text-dim cursor-pointer hover:bg-glass-hover hover:text-primary"
              type="button"
              aria-label="关闭通知"
              onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
