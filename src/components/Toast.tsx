import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm px-4 sm:px-0 pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? XCircle
              : toast.type === 'warning'
                ? AlertTriangle
                : Info;

        const accent =
          toast.type === 'success'
            ? 'text-[#24D6A5]'
            : toast.type === 'error'
              ? 'text-rose-400'
              : toast.type === 'warning'
                ? 'text-amber-400'
                : 'text-[#7965FF]';

        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto cf-glass rounded-xl p-3.5 shadow-xl flex items-start gap-3 transition-transform duration-200"
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${accent}`} aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#111625] dark:text-[#F5F7FF] leading-snug">
                {toast.title}
              </p>
              {toast.message && (
                <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 leading-relaxed">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={`Dismiss ${toast.title}`}
              className="p-1 rounded-md text-[#929BAD] hover:text-[#F5F7FF] hover:bg-white/5 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
