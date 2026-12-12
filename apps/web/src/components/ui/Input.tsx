import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface FieldProps {
  label?: string;
  error?: string;
  hint?: string;
}

const baseField =
  'w-full rounded-xl border border-line bg-white/5 px-3.5 py-2.5 text-sm text-foam placeholder:text-mute/70 transition focus:border-teal focus:outline-none';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldProps>(
  ({ label, error, hint, className = '', id, ...rest }, ref) => {
    const fieldId = id ?? rest.name;
    return (
      <label className="block space-y-1.5" htmlFor={fieldId}>
        {label && <span className="block text-xs font-medium text-mute">{label}</span>}
        <input ref={ref} id={fieldId} className={`${baseField} ${error ? 'border-[#ff8b7a]' : ''} ${className}`} {...rest} />
        {error ? <span className="block text-xs text-[#ff8b7a]">{error}</span> : hint ? <span className="block text-xs text-mute">{hint}</span> : null}
      </label>
    );
  },
);
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & FieldProps>(
  ({ label, error, className = '', id, children, ...rest }, ref) => {
    const fieldId = id ?? rest.name;
    return (
      <label className="block space-y-1.5" htmlFor={fieldId}>
        {label && <span className="block text-xs font-medium text-mute">{label}</span>}
        <select ref={ref} id={fieldId} className={`${baseField} bg-[#101826] ${className}`} {...rest}>
          {children}
        </select>
        {error && <span className="block text-xs text-[#ff8b7a]">{error}</span>}
      </label>
    );
  },
);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps>(
  ({ label, error, className = '', id, ...rest }, ref) => {
    const fieldId = id ?? rest.name;
    return (
      <label className="block space-y-1.5" htmlFor={fieldId}>
        {label && <span className="block text-xs font-medium text-mute">{label}</span>}
        <textarea ref={ref} id={fieldId} className={`${baseField} ${className}`} {...rest} />
        {error && <span className="block text-xs text-[#ff8b7a]">{error}</span>}
      </label>
    );
  },
);
Textarea.displayName = 'Textarea';
