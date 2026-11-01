// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: InfoTooltip — small (i) button whose text shows on hover and
// on keyboard focus (role="tooltip", linked via aria-describedby).
// Escape hides it.
// ============================================================

import React, { useEffect, useId, useState } from 'react';
import { Info } from 'lucide-react';

export interface InfoTooltipProps {
  text: string;
  /** Accessible name of the trigger, e.g. "About recruiter visibility". */
  label: string;
  /** Which side of the icon the bubble opens toward. */
  align?: 'left' | 'right';
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({ text, label, align = 'right' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const tooltipId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setIsOpen(false);
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={tooltipId}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onClick={() => setIsOpen((o) => !o)}
        className="p-0.5 rounded-full text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {/* Always rendered so aria-describedby resolves; hidden visually when closed */}
      <span
        id={tooltipId}
        role="tooltip"
        className={`absolute top-full mt-2 z-50 w-56 rounded-lg bg-ink px-3 py-2 text-xs leading-snug text-white shadow-lg ${
          align === 'right' ? 'right-0' : 'left-0'
        } ${isOpen ? 'visible opacity-100' : 'invisible opacity-0'} transition-opacity motion-reduce:transition-none`}
      >
        {text}
      </span>
    </span>
  );
};

export default InfoTooltip;
