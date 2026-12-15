import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

export interface FieldWrapperProps {
  label?: ReactNode;
  error?: string | null;
  hint?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, error, hint, children, className = '' }: FieldWrapperProps) {
  return (
    <label className={`flex flex-col gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 ${className}`}>
      {label && <span className="inline-flex items-center gap-1.5">{label}</span>}
      {children}
      {hint && !error && <span className="text-[11px] font-normal text-stone-500">{hint}</span>}
      {error && (
        <span role="alert" className="text-[11px] font-medium text-red-700 dark:text-red-400">
          {error}
        </span>
      )}
    </label>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ hasError = false, className = '', ...rest }: InputProps) {
  return (
    <input
      className={`h-11 w-full rounded-lg border bg-[#FAF8F5] px-3 text-sm text-stone-900 placeholder:text-stone-400 outline-none transition-colors focus:border-[#8F6235] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#12100E] dark:text-stone-100 dark:placeholder:text-stone-600 dark:focus:border-[#C89B68] ${
        hasError
          ? 'border-red-400 dark:border-red-700'
          : 'border-stone-200 dark:border-stone-700'
      } ${className}`}
      {...rest}
    />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({ hasError = false, className = '', ...rest }: TextareaProps) {
  return (
    <textarea
      className={`w-full rounded-lg border bg-[#FAF8F5] p-3 text-sm text-stone-900 placeholder:text-stone-400 outline-none transition-colors focus:border-[#8F6235] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#12100E] dark:text-stone-100 dark:placeholder:text-stone-600 dark:focus:border-[#C89B68] ${
        hasError
          ? 'border-red-400 dark:border-red-700'
          : 'border-stone-200 dark:border-stone-700'
      } ${className}`}
      {...rest}
    />
  );
}
