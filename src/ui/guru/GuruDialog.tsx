// Kerangka dialog perangkat guru: modal, fokus terkunci di dalam, Esc menutup,
// dan pintasan keyboard meja kerja (Delete, R, Ctrl+Z, …) tidak bocor keluar.
import { useEffect, useId, useRef, type ReactNode } from 'react';
import './dialog.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function GuruDialog({
  title,
  kicker,
  onClose,
  children,
  size = 'md',
  actions,
}: {
  title: string;
  kicker?: string;
  onClose: () => void;
  children: ReactNode;
  size?: 'md' | 'lg';
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const box = ref.current;
    const first = box?.querySelector<HTMLElement>('[data-autofocus]');
    (first ?? box)?.focus();
    return () => {
      if (prev && document.contains(prev)) prev.focus();
    };
  }, []);

  return (
    <div
      className="g-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={`g-dialog g-dialog-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
            return;
          }
          if (e.key !== 'Tab' || !ref.current) return;
          const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
          if (!els.length) return;
          const first = els[0];
          const last = els[els.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="g-dialog-head">
          <div className="g-dialog-titles">
            {kicker && <span className="g-dialog-kicker">{kicker}</span>}
            <h2 id={titleId}>{title}</h2>
          </div>
          {actions}
          <button type="button" className="g-x" onClick={onClose} aria-label="Tutup">
            ✕
          </button>
        </header>
        <div className="g-dialog-body">{children}</div>
      </div>
    </div>
  );
}
