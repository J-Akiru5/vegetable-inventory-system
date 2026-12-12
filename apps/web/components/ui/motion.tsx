"use client";

import { gsap } from "gsap";
import { type ReactNode, useEffect, useRef, useState } from "react";

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** Title + first block entrance: fade/translate 8px, 260ms. */
export function PageEnter({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const element = ref.current;
    if (!element || reduced) return;
    const tween = gsap.fromTo(
      element,
      { opacity: 0, y: 8 },
      { opacity: 1, y: 0, duration: 0.26, ease: "power2.out", clearProps: "opacity,transform" },
    );
    // If requestAnimationFrame is paused (background tab, battery saver), never
    // leave the page stuck at the hidden start state.
    const safety = window.setTimeout(() => {
      gsap.set(element, { clearProps: "opacity,transform" });
    }, 700);
    return () => {
      window.clearTimeout(safety);
      tween.kill();
    };
  }, [reduced]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/**
 * List stagger: 0.03s, max 12 rows animated; the rest render instantly.
 * Remount with `key` when the dataset changes so the effect runs once per dataset.
 */
export function StaggerList({
  children,
  className,
  max = 12,
}: {
  children: ReactNode;
  className?: string;
  max?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const element = ref.current;
    if (!element || reduced) return;
    const items = Array.from(element.children).slice(0, max);
    if (items.length === 0) return;
    const tween = gsap.fromTo(
      items,
      { opacity: 0, y: 6 },
      {
        opacity: 1,
        y: 0,
        duration: 0.24,
        ease: "power2.out",
        stagger: 0.03,
        clearProps: "opacity,transform",
      },
    );
    const safety = window.setTimeout(() => {
      gsap.set(items, { clearProps: "opacity,transform" });
    }, 900);
    return () => {
      window.clearTimeout(safety);
      tween.kill();
    };
  }, [reduced, max]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** KPI count-up: 500ms once per mount, snapped to integers. */
export function CountUp({
  value,
  format,
  className,
}: {
  value: number;
  format: (value: number) => string;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const formatRef = useRef(format);
  formatRef.current = format;
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    const state = { current: 0 };
    const tween = gsap.to(state, {
      current: value,
      duration: 0.5,
      ease: "power2.out",
      onUpdate: () => setDisplay(Math.round(state.current)),
      onComplete: () => setDisplay(value),
    });
    const safety = window.setTimeout(() => setDisplay(value), 800);
    return () => {
      window.clearTimeout(safety);
      tween.kill();
    };
  }, [value, reduced]);

  return <span className={className}>{formatRef.current(display)}</span>;
}
