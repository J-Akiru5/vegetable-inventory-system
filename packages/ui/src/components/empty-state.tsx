import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start border border-dashed border-line bg-raised/60 px-6 py-10">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf/10 text-leaf">
        <Icon size={18} strokeWidth={1.7} />
      </span>
      <h3 className="mt-4 font-display text-xl tracking-[-0.01em]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-ink-soft">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
