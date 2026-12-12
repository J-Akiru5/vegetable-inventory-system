import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes } from "react";
import { cn } from "../lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        "h-11 w-full rounded border bg-raised px-3 text-sm text-ink placeholder:text-muted focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20",
        invalid ? "border-beet" : "border-line-strong",
        className,
      )}
      {...props}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn(
          "h-11 w-full appearance-none rounded border border-line-strong bg-raised px-3 text-sm text-ink focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20",
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );
  },
);

export function Label({
  children,
  htmlFor,
  hint,
}: {
  children: React.ReactNode;
  htmlFor?: string;
  hint?: string;
}) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label
        htmlFor={htmlFor}
        className="font-mono text-[12px] uppercase tracking-[0.14em] text-ink-soft"
      >
        {children}
      </label>
      {hint ? <span className="text-[13px] text-ink-soft">{hint}</span> : null}
    </div>
  );
}
