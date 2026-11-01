// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: AvatarCompletenessRing — SVG progress ring drawn around the
// avatar (green progress, grey track, animated), a "%" pill at the bottom,
// and a popover listing what's missing. Hovering the ring or clicking the
// pill opens it; picking an item opens the section that fixes it.
// ============================================================

import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { ProfileCompleteness } from './profileCompleteness';
import { ProfileSectionKey } from './profileSections';

export const RING_OUTER_PX = 116;
const STROKE_PX = 5;
/** Gap between the ring and the photo; the photo is RING_OUTER_PX - 2 * inset. */
export const RING_INSET_PX = 7;

export interface AvatarCompletenessRingProps {
  completeness: ProfileCompleteness;
  onOpenSection: (key: ProfileSectionKey) => void;
  /** Close and ignore hover while another avatar control (photo menu) is open. */
  suppressed?: boolean;
  /** The photo / initials circle, sized to fill the inset area. */
  children: React.ReactNode;
}

export const AvatarCompletenessRing: React.FC<AvatarCompletenessRingProps> = ({
  completeness,
  onOpenSection,
  suppressed = false,
  children,
}) => {
  const { percent, missing } = completeness;
  const [isOpen, setIsOpen] = useState(false);
  // Animate from 0 on mount, then between values on change (CSS transition).
  const [drawnPercent, setDrawnPercent] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<number>();
  const popoverId = useId();
  const label = `Profile ${percent}% complete`;

  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawnPercent(percent));
    return () => cancelAnimationFrame(frame);
  }, [percent]);

  useEffect(() => {
    if (suppressed) setIsOpen(false);
  }, [suppressed]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsOpen(false);
      badgeRef.current?.focus();
    };
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClick);
    };
  }, [isOpen]);

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const hoverOpen = () => {
    if (suppressed) return;
    window.clearTimeout(hoverTimer.current);
    setIsOpen(true);
  };
  const hoverClose = () => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setIsOpen(false), 200);
  };

  const radius = (RING_OUTER_PX - STROKE_PX) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, drawnPercent)) / 100) * circumference;

  return (
    <div ref={containerRef} className="relative" onMouseLeave={hoverClose}>
      <div
        className="relative"
        style={{ width: RING_OUTER_PX, height: RING_OUTER_PX }}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <svg
          width={RING_OUTER_PX}
          height={RING_OUTER_PX}
          viewBox={`0 0 ${RING_OUTER_PX} ${RING_OUTER_PX}`}
          className="absolute inset-0 -rotate-90"
          aria-hidden="true"
          onMouseEnter={hoverOpen}
        >
          <circle
            cx={RING_OUTER_PX / 2}
            cy={RING_OUTER_PX / 2}
            r={radius}
            fill="none"
            strokeWidth={STROKE_PX}
            className="stroke-line"
          />
          <circle
            cx={RING_OUTER_PX / 2}
            cy={RING_OUTER_PX / 2}
            r={radius}
            fill="none"
            strokeWidth={STROKE_PX}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="stroke-success transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
          />
        </svg>
        <div className="absolute rounded-full overflow-hidden" style={{ inset: RING_INSET_PX }}>
          {children}
        </div>
      </div>

      {/* % pill, attached to the bottom of the ring */}
      <button
        ref={badgeRef}
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        onMouseEnter={hoverOpen}
        aria-label={`${label}. ${missing.length > 0 ? 'Show missing items' : 'Nothing left to add'}`}
        aria-expanded={isOpen}
        aria-controls={popoverId}
        className="absolute left-1/2 -translate-x-1/2 -bottom-2.5 px-2 py-0.5 rounded-full bg-white text-ink text-[11px] font-bold tabular-nums leading-tight border-2 border-success shadow-sm hover:bg-success-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        {percent}%
      </button>

      {isOpen && (
        <div
          id={popoverId}
          onMouseEnter={hoverOpen}
          className="absolute z-40 top-full mt-5 left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 w-72 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-line shadow-xl overflow-hidden"
        >
          <p className="px-4 pt-3 text-sm font-semibold text-ink">{label}</p>
          {missing.length > 0 ? (
            <>
              <p className="px-4 pb-2 text-xs text-muted">Complete these to stand out</p>
              <ul className="max-h-72 overflow-y-auto pb-1 border-t border-line">
                {missing.map((item) => (
                  <li key={item.id}>
                    {item.section ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          onOpenSection(item.section as ProfileSectionKey);
                        }}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs text-body hover:bg-chip focus-visible:bg-chip focus-visible:outline-none"
                      >
                        <span>{item.label}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="px-4 py-2.5 text-xs text-muted">
                        <span>{item.label}</span>
                        {item.note && <span className="block text-[11px] mt-0.5">{item.note}</span>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="px-4 pb-3 pt-1 flex items-center gap-1.5 text-xs font-semibold text-success">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Nothing left to add
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default AvatarCompletenessRing;
