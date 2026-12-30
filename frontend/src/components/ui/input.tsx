import { Eye, EyeOff } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, label, error, id, ...props }, ref) => {
    const fallbackId = React.useId();
    const inputId = id ?? fallbackId;
    const [visible, setVisible] = React.useState(false);
    const password = type === 'password';
    return (
      <div className="space-y-2">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-semibold text-text-secondary">
            {label}
          </label>
        )}
        <div className="relative">
          <input
            type={password && visible ? 'text' : type}
            id={inputId}
            {...props}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={[props['aria-describedby'], error && inputId + '-error'].filter(Boolean).join(' ') || undefined}
            className={cn(
              'flex h-12 w-full rounded-xl border border-border bg-surface px-4 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted/80 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15',
              password && 'pr-12',
              error && 'border-error focus:ring-error/20',
              className
            )}
            ref={ref}
          />
          {password && (
            <button type="button" onClick={() => setVisible(!visible)}
              aria-label={visible ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-xl text-text-muted hover:text-primary">
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          )}
        </div>
        {error && <p id={inputId + '-error'} role="alert" className="text-xs text-error">{error}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';

export { Input };
