import { useEffect } from 'react';
import { useStore, store } from '../state.js';

export function ToastStack() {
  const toasts = useStore((s) => s.toasts);

  // Auto-dismiss toasts after 6s.
  useEffect(() => {
    if (!toasts.length) return;
    const timers = toasts.map((_, idx) =>
      setTimeout(() => store.dismissToast(idx), 6000)
    );
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [toasts.length]);

  if (!toasts.length) return null;
  return (
    <div className="toast-stack">
      {toasts.map((n, idx) => (
        <div key={`${n.ts}-${idx}`} className="toast">
          <div className="head">
            <span>{label(n.kind)}</span>
            <span
              className="mono"
              style={{ color: 'var(--text-3)', cursor: 'pointer' }}
              onClick={() => store.dismissToast(idx)}
            >
              ✕
            </span>
          </div>
          <div className="body">{n.message}</div>
        </div>
      ))}
    </div>
  );
}

function label(k: string) {
  switch (k) {
    case 'new_top3':
      return 'New Top-3 Setup';
    case 'confidence_spike':
      return 'Confidence Spike';
    case 'setup_invalidated_sl':
      return 'Stop Hit';
    case 'setup_invalidated_t1':
      return 'Target 1 Hit';
    case 'cycle_failed':
      return 'Cycle Failed';
    default:
      return k;
  }
}
