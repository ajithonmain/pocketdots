import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

const DISMISS_DISTANCE = 110;

/** A bottom sheet. Drag the top bar down, or press Escape, to dismiss. */
export function Sheet({
  label,
  header,
  footer,
  active,
  full = false,
  onClose,
  children,
}: {
  label: string;
  header: ReactNode;
  footer?: ReactNode;
  /** Only the front sheet reacts to input. */
  active: boolean;
  /** A whole page that cannot be dragged away. */
  full?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onClose]);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (full || (event.target as Element).closest('button, input')) return;
    start.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (start.current !== null) setOffset(Math.max(0, event.clientY - start.current));
  };
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    if (offset > DISMISS_DISTANCE) onClose();
    setOffset(0);
  };

  return (
    <div className="scrim" inert={!active}>
      <div
        ref={panel}
        className={full ? 'sheet sheet-page' : 'sheet'}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={offset ? { transform: `translateY(${offset}px)`, transition: 'none' } : undefined}
      >
        <div
          className="sheet-top"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          {!full && <span className="grabber" aria-hidden="true" />}
          <div className="sheet-header">{header}</div>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </div>
  );
}
