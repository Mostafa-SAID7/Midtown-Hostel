import { useEffect, useRef, useState, type ReactNode } from 'react';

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

      {open && (
        <div
          role="menu"
          className={`absolute z-50 mt-2 min-w-[12.5rem] rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg dark:border-stone-700 dark:bg-[#1C1917] ${
            align === 'end' ? 'end-0' : 'start-0'
          }`}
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
        </div>
      )}
    </div>
  );
}
