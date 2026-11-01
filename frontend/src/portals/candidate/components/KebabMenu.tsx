// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: KebabMenu — "⋮" actions menu (e.g. Edit / Delete).
// Keyboard: Enter/Space opens, ↑/↓ move, Esc closes and returns focus.
// ============================================================

import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreVertical } from 'lucide-react';

export interface KebabMenuItem {
  label: string;
  onSelect: () => void;
  icon?: React.ReactNode;
  danger?: boolean;
}

export interface KebabMenuProps {
  /** Accessible name for the trigger, e.g. "Actions for Product Designer at Google". */
  label: string;
  items: KebabMenuItem[];
}

export const KebabMenu: React.FC<KebabMenuProps> = ({ label, items }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  const close = (returnFocus = true) => {
    setIsOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[0]?.focus();
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [isOpen]);

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    const index = itemRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      itemRefs.current[(index + delta + items.length) % items.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      itemRefs.current[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen((o) => !o)}
        className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-soft transition-colors focus-visible:outline-2 focus-visible:outline-action"
      >
        <MoreVertical className="w-4 h-4" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 top-full mt-1 min-w-[140px] bg-white rounded-xl shadow-xl border border-line py-1 z-30"
        >
          {items.map((item, i) => (
            <button
              key={item.label}
              ref={(el) => (itemRefs.current[i] = el)}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close(false);
                item.onSelect();
              }}
              className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 focus-visible:outline-none ${
                item.danger
                  ? 'text-danger hover:bg-danger-soft focus:bg-danger-soft'
                  : 'text-ink hover:bg-soft focus:bg-soft'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default KebabMenu;
