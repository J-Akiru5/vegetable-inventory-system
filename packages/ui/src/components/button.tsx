import { type ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "../lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variants: Record<Variant, string> = {
  primary:
    "border border-leaf bg-leaf text-[color:var(--btn-primary-text)] hover:bg-[color:var(--btn-primary-hover)] hover:border-[color:var(--btn-primary-hover)] disabled:opacity-40",
  secondary:
    "border border-line bg-raised text-ink hover:border-ink/30 hover:bg-paper disabled:opacity-40",
  ghost: "border border-transparent bg-transparent text-ink-soft hover:bg-ink/5",
  danger: "border border-beet/30 bg-beet/10 text-beet hover:bg-beet/15",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-[15px]",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-sm",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
});
