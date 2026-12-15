import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useUiStore } from '@/store/uiStore';

const ICONS = {
  info: Info,
  success: CheckCircle2,
  error: AlertCircle,
};

export function Toast() {
  const toast = useUiStore((state) => state.toast);
  const dismissToast = useUiStore((state) => state.dismissToast);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => dismissToast(), 3800);
    return () => window.clearTimeout(timeout);
  }, [dismissToast, toast]);

  if (!toast) return null;
  const Icon = ICONS[toast.tone];

  return (
    <div className={`toast ${toast.tone}`} role="status" aria-live="polite">
      <Icon size={17} />
      <span>{toast.message}</span>
      <button
        type="button"
        className="toast-close"
        onClick={dismissToast}
        aria-label="Dismiss notification"
      >
        <X size={14} />
      </button>
    </div>
  );
}
