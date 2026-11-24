import type { ReactElement } from 'react';
import { Input, type InputProps } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface FormFieldProps extends InputProps {
  label: string;
  error?: string;
  hint?: string;
}

/** Label + input + inline error/hint, wired for accessibility. */
export function FormField({ label, error, hint, id, className, ...props }: FormFieldProps): ReactElement {
  const fieldId = id ?? props.name ?? label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="space-y-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium leading-none">
        {label}
      </label>
      <Input
        id={fieldId}
        aria-invalid={error !== undefined}
        aria-describedby={error !== undefined ? `${fieldId}-error` : undefined}
        className={cn(
          error !== undefined && 'border-destructive focus-visible:ring-destructive',
          className,
        )}
        {...props}
      />
      {error !== undefined ? (
        <p id={`${fieldId}-error`} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : hint !== undefined ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
