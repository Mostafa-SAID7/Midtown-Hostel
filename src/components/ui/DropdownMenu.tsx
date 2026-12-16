import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface DropdownMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface DropdownMenuProps {
  trigger: ReactNode;
  items: Array<DropdownMenuItem | { type: 'separator'; id: string }>;
  align?: 'start' | 'end';
  ariaLabel?: string;
}

export function DropdownMenu({
  trigger,
  items,
  align = 'end',
  ariaLabel = 'Actions menu',
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // The menu is portalled to the body and positioned from the trigger's box. Inside a
  // scrolling table it would otherwise be clipped by the container's overflow, which is
  // what cut "View Details & Notes" off at the bottom edge of the bookings table.
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const place = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const rect = trigger.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const margin = 8;
      const below = rect.bottom + margin;
      const above = rect.top - menuRect.height - margin;
      const fitsBelow = below + menuRect.height <= window.innerHeight - margin;
      const top = fitsBelow ? below : Math.max(margin, above);
      const left =
        align === 'end'
          ? Math.max(margin, Math.min(rect.right - menuRect.width, window.innerWidth - menuRect.width - margin))
          : Math.max(margin, Math.min(rect.left, window.innerWidth - menuRect.width - margin));
      setPosition({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <div
        ref={triggerRef}
        role="button"
        tabIndex={0}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        className="inline-flex cursor-pointer"
      >
        {trigger}
      </div>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              top: position ? position.top : -9999,
              left: position ? position.left : -9999,
            }}
            className="fixed z-[60] min-w-[12.5rem] max-w-[min(20rem,calc(100vw-1rem))] rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg dark:border-stone-700 dark:bg-[#1C1917]"
          >
          {items.map((item) => {
            if ('type' in item && item.type === 'separator') {
              return (
                <div
                  key={item.id}
                  role="separator"
                  className="my-1 h-px bg-stone-200 dark:bg-stone-800"
                />
              );
            }
            const entry = item as DropdownMenuItem;
            return (
              <button
                key={entry.id}
                type="button"
                role="menuitem"
                disabled={entry.disabled}
                onClick={() => {
                  setOpen(false);
                  entry.onSelect();
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  entry.danger
                    ? 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
                    : 'text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
                }`}
              >
                {entry.icon && <span className="shrink-0 opacity-80">{entry.icon}</span>}
                <span className="truncate">{entry.label}</span>
              </button>
            );
          })}
          </div>,
          document.body,
        )}
    </div>
  );
}
