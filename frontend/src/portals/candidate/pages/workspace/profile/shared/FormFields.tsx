// ============================================================
// Clyptus Job Portal - Candidate Portal
// Labelled form controls for the profile edit modals. Each wires up
// htmlFor/id, aria-invalid and aria-describedby for its error message.
// Spread react-hook-form's register() result onto them.
// ============================================================

import React, { forwardRef, useId } from 'react';

const controlClass = (hasError: boolean) =>
  `w-full px-3 py-2.5 rounded-lg border bg-white text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand-soft focus:border-brand disabled:bg-soft disabled:text-muted ${
    hasError ? 'border-danger' : 'border-line'
  }`;

interface FieldShellProps {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}

const FieldShell: React.FC<FieldShellProps> = ({ id, label, required, error, hint, children }) => (
  <div>
    <label htmlFor={id} className="block text-xs font-semibold text-ink mb-1">
      {label}
      {required && (
        <span className="text-danger" aria-hidden="true">
          {' '}*
        </span>
      )}
    </label>
    {children}
    {hint && !error && (
      <p id={`${id}-hint`} className="text-[11px] text-muted mt-1">
        {hint}
      </p>
    )}
    {error && (
      <p id={`${id}-error`} className="text-xs text-danger mt-1" role="alert">
        {error}
      </p>
    )}
  </div>
);

type BaseProps = { label: string; error?: string; hint?: React.ReactNode; required?: boolean };

function describedBy(id: string, error?: string, hint?: React.ReactNode) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export const TextField = forwardRef<HTMLInputElement, BaseProps & React.InputHTMLAttributes<HTMLInputElement>>(
  ({ label, error, hint, required, id, className, ...rest }, ref) => {
    const autoId = useId();
    const fieldId = id ?? autoId;
    return (
      <FieldShell id={fieldId} label={label} required={required} error={error} hint={hint}>
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={Boolean(error)}
          aria-required={required || undefined}
          aria-describedby={describedBy(fieldId, error, hint)}
          className={`${controlClass(Boolean(error))} ${className ?? ''}`}
          {...rest}
        />
      </FieldShell>
    );
  },
);
TextField.displayName = 'TextField';

export const TextAreaField = forwardRef<
  HTMLTextAreaElement,
  BaseProps & React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ label, error, hint, required, id, className, ...rest }, ref) => {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} required={required} error={error} hint={hint}>
      <textarea
        ref={ref}
        id={fieldId}
        aria-invalid={Boolean(error)}
        aria-required={required || undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={`${controlClass(Boolean(error))} ${className ?? ''}`}
        {...rest}
      />
    </FieldShell>
  );
});
TextAreaField.displayName = 'TextAreaField';

export const SelectField = forwardRef<
  HTMLSelectElement,
  BaseProps & React.SelectHTMLAttributes<HTMLSelectElement> & { options: Array<{ value: string; label: string }> }
>(({ label, error, hint, required, id, className, options, ...rest }, ref) => {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} required={required} error={error} hint={hint}>
      <select
        ref={ref}
        id={fieldId}
        aria-invalid={Boolean(error)}
        aria-required={required || undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={`${controlClass(Boolean(error))} ${className ?? ''}`}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
});
SelectField.displayName = 'SelectField';

/** Multi-select as a row of checkbox chips inside a fieldset (controlled: use with react-hook-form Controller). */
export const CheckboxGroupField: React.FC<{
  legend: string;
  options: readonly string[];
  value: string[];
  onChange: (next: string[]) => void;
  required?: boolean;
  error?: string;
}> = ({ legend, options, value, onChange, required, error }) => {
  const errorId = useId();
  const toggle = (option: string) =>
    onChange(value.includes(option) ? value.filter((v) => v !== option) : [...value, option]);
  return (
    <fieldset aria-describedby={error ? errorId : undefined} aria-invalid={Boolean(error)}>
      <legend className="block text-xs font-semibold text-ink mb-1.5">
        {legend}
        {required && (
          <span className="text-danger" aria-hidden="true">
            {' '}*
          </span>
        )}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = value.includes(option);
          return (
            <label
              key={option}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-action ${
                checked ? 'border-brand bg-brand-soft text-link font-semibold' : 'border-line bg-white text-ink hover:border-line-strong'
              }`}
            >
              <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(option)} />
              {option}
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="text-xs text-danger mt-1" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
};
