import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export interface AccordionEntry {
  id: string | number;
  kicker?: string;
  title: string;
  content: ReactNode;
}

export interface AccordionProps {
  items: AccordionEntry[];
  defaultOpenId?: string | number;
}

export function Accordion({ items, defaultOpenId }: AccordionProps) {
  const [openId, setOpenId] = useState<string | number | null>(defaultOpenId ?? items[0]?.id ?? null);

  return (
    <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-[#1C1917]">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="flex w-full items-center justify-between gap-4 px-6 py-4 text-start transition-colors hover:bg-stone-50/70 dark:hover:bg-stone-900/40"
            >
              <div className="space-y-0.5">
                {item.kicker && <p className="text-[11px] text-stone-500">{item.kicker}</p>}
                <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  {item.title}
                </h3>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-stone-500 transition-transform duration-150 ${
                  isOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {isOpen && (
              <div className="px-6 pb-5 pt-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                {item.content}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
