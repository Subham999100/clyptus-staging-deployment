// ============================================================
// Clyptus Job Portal - Candidate Portal (Design B)
// Component: Modal
// Accessible modal dialog (desktop) & bottom sheet (mobile)
// Focus trap, Esc to close, focus return, dirty-state confirmation guard
// ============================================================

import React, { useEffect, useRef, useState, useId } from 'react';
import { X, Loader2 } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  isDirty?: boolean;
  isSubmitting?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
  saveLabel?: string;
  cancelLabel?: string;
  showFooter?: boolean;
  maxWidth?: 'md' | 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  isDirty = false,
  isSubmitting = false,
  onSubmit,
  saveLabel = 'Save changes',
  cancelLabel = 'Cancel',
  showFooter = true,
  maxWidth = 'lg',
  children,
}) => {
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    if (isOpen) {
      previouslyFocusedRef.current = document.activeElement as HTMLElement;
      // Focus the first form field; fall back to the first focusable (the close button)
      const timer = setTimeout(() => {
        const root = modalRef.current;
        const target =
          root?.querySelector<HTMLElement>('[data-autofocus]') ??
          root?.querySelector<HTMLElement>(
            'form input:not([disabled]):not([type="hidden"]):not(.sr-only), form select:not([disabled]), form textarea:not([disabled])',
          ) ??
          root?.querySelector<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])');
        target?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      if (previouslyFocusedRef.current) {
        previouslyFocusedRef.current.focus();
      }
      setShowDiscardConfirm(false);
    }
  }, [isOpen]);

  // Intercept close requests if dirty
  const handleRequestClose = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
    } else {
      onClose();
    }
  };

  const handleConfirmDiscard = () => {
    setShowDiscardConfirm(false);
    onClose();
  };

  // Keyboard navigation: Escape key & focus trap
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // The discard-confirm dialog on top owns the keyboard while it is open
      if (showDiscardConfirm) return;
      if (e.key === 'Escape' && !isSubmitting) {
        e.preventDefault();
        handleRequestClose();
      } else if (e.key === 'Tab') {
        const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable || focusable.length === 0) return;

        const firstElement = focusable[0];
        const lastElement = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === firstElement) {
          e.preventDefault();
          lastElement.focus();
        } else if (!e.shiftKey && document.activeElement === lastElement) {
          e.preventDefault();
          firstElement.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDirty, isSubmitting, showDiscardConfirm]);

  // Prevent background scroll when modal open
  useEffect(() => {
    if (isOpen) {
      const originalStyle = window.getComputedStyle(document.body).overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const maxWidthStyles = {
    md: 'max-w-md',
    lg: 'max-w-xl',
    xl: 'max-w-2xl',
    '2xl': 'max-w-3xl',
  }[maxWidth];

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs transition-opacity overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
      >
        <div
          ref={modalRef}
          className={`bg-white w-full ${maxWidthStyles} rounded-t-3xl sm:rounded-2xl shadow-2xl border border-line max-h-[92vh] max-h-[92dvh] sm:max-h-[88vh] flex flex-col animate-in fade-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200 overflow-hidden`}
        >
          {/* Header */}
          <div className="p-5 sm:p-6 border-b border-line flex items-center justify-between gap-3 bg-white shrink-0">
            <div className="min-w-0">
              <h2 id={titleId} className="candidate-heading text-lg sm:text-xl font-semibold text-ink">
                {title}
              </h2>
              {subtitle && (
                <p id={subtitleId} className="text-xs text-muted mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSubmitting}
              className="p-2 -mr-1 rounded-lg text-muted hover:text-ink hover:bg-soft transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Form wrapper */}
          <form
            noValidate
            onSubmit={(e) => {
              if (onSubmit) {
                e.preventDefault();
                onSubmit(e);
              }
            }}
            aria-busy={isSubmitting}
            className="flex flex-col flex-1 min-h-0"
          >
            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5 text-sm text-ink">
              {children}
            </div>

            {/* Footer */}
            {showFooter && (
              <div className="p-4 sm:p-5 border-t border-line bg-canvas flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleRequestClose}
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg border border-line bg-white text-ink hover:bg-soft text-sm sm:text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                >
                  {cancelLabel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-lg bg-action hover:bg-action-hover text-on-action text-sm sm:text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>{isSubmitting ? 'Saving...' : saveLabel}</span>
                </button>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Discard changes guard */}
      <ConfirmDialog
        isOpen={showDiscardConfirm}
        title="Discard Unsaved Changes?"
        message="You have unsaved changes in this section. Closing will discard them."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        variant="warning"
        onConfirm={handleConfirmDiscard}
        onCancel={() => setShowDiscardConfirm(false)}
      />
    </>
  );
};
export default Modal;
