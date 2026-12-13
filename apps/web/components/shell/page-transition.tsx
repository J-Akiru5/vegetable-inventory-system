"use client";

import type { ReactNode } from "react";

/**
 * Material fade-through on the compact shell. Remounted by `template.tsx` on
 * every navigation, so it runs once per route. Desktop is a no-op, and the
 * global reduced-motion rule collapses the animation to an instant cut.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="m3-page-enter">{children}</div>;
}
