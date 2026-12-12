"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/providers/language-provider";
import { usePrefersReducedMotion } from "@/components/ui/motion";
import {
  type AssistantAction,
  assistantTargetDefinition,
  describeAssistantAction,
  isAssistantTargetId,
} from "@/lib/ai/actions";
import { useAssistantChat } from "./assistant-provider";

const TARGET_TIMEOUT_MS = 4000;
const HIGHLIGHT_DURATION_MS = 4500;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function waitForRoute(path: string, cancelled: () => boolean): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < TARGET_TIMEOUT_MS) {
    if (cancelled()) return false;
    if (window.location.pathname === path) return true;
    await wait(100);
  }
  return window.location.pathname === path;
}

function visibleTarget(target: string): HTMLElement | null {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(`[data-assistant-target="${target}"]`),
  ).filter((node) => node.isConnected && node.getClientRects().length > 0);
  if (nodes.length === 0) return null;
  // Prefer the control in the page body over a duplicate nav/sidebar shortcut.
  return nodes.find((node) => !node.closest("aside, nav")) ?? nodes[0];
}

async function waitForTarget(
  target: string,
  cancelled: () => boolean,
): Promise<HTMLElement | null> {
  const started = Date.now();
  while (Date.now() - started < TARGET_TIMEOUT_MS) {
    if (cancelled()) return null;
    const element = visibleTarget(target);
    if (element) return element;
    await wait(120);
  }
  return null;
}

function placeTip(tip: HTMLElement, element: HTMLElement): void {
  if (!element.isConnected) return;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;
  const width = Math.min(Math.max(tip.offsetWidth, 120), window.innerWidth - 16);
  const left = Math.min(Math.max(rect.left, 8), window.innerWidth - width - 8);
  const top = rect.top > 64 ? rect.top - 38 : rect.bottom + 10;
  tip.style.left = `${left}px`;
  tip.style.top = `${Math.max(top, 8)}px`;
}

function clearPointCues(): void {
  for (const element of document.querySelectorAll<HTMLElement>("[data-assistant-highlighted]")) {
    element.style.outline = "";
    element.style.outlineOffset = "";
    element.style.boxShadow = "";
    element.removeAttribute("data-assistant-highlighted");
  }
  document.querySelectorAll("[data-assistant-tip]").forEach((tip) => {
    tip.remove();
  });
}

export function AssistantActionRunner() {
  const { pending, acknowledge } = useAssistantChat();
  const { t } = useI18n();
  const router = useRouter();
  const reduced = usePrefersReducedMotion();
  const [announcement, setAnnouncement] = useState("");
  const timersRef = useRef<number[]>([]);

  const resetCues = useCallback(() => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
    clearPointCues();
  }, []);

  // A point-at cue outlives the action batch, so cleanup happens on unmount or
  // when the next batch starts — not when the batch is acknowledged.
  useEffect(() => resetCues, [resetCues]);

  useEffect(() => {
    if (!pending) return;
    const actionSet = pending;
    let cancelled = false;
    const isCancelled = () => cancelled;
    resetCues();

    async function runHighlight(action: Extract<AssistantAction, { type: "highlight" }>) {
      if (!isAssistantTargetId(action.target)) return;
      const definition = assistantTargetDefinition(action.target);
      const route = definition?.route ?? null;
      if (route && window.location.pathname !== route) {
        router.push(route);
        // Wait for the destination route and its first render before looking
        // for the target. A fixed 160ms wait can highlight the old page and
        // leave a tooltip behind after the new page replaces it.
        if (!(await waitForRoute(route, isCancelled))) return;
        await wait(250);
      }
      if (isCancelled()) return;

      const element = await waitForTarget(action.target, isCancelled);
      if (!element || isCancelled()) {
        setAnnouncement(
          t("assistant.actionMissing", { target: t(definition?.labelKey ?? "common.search") }),
        );
        return;
      }

      const label = t(definition?.labelKey ?? "common.search");
      element.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "center",
        inline: "nearest",
      });

      const previousOutline = element.style.outline;
      const previousOutlineOffset = element.style.outlineOffset;
      const previousBoxShadow = element.style.boxShadow;
      element.style.outline = "3px solid var(--celery)";
      element.style.outlineOffset = "4px";
      element.style.boxShadow = "0 0 0 7px rgba(199, 227, 107, 0.35)";
      element.setAttribute("data-assistant-highlighted", action.target);

      const tip = document.createElement("div");
      tip.setAttribute("aria-hidden", "true");
      tip.setAttribute("data-assistant-tip", "true");
      tip.textContent = t("assistant.pointingAt", { target: label });
      tip.style.cssText = [
        "position:fixed",
        "z-index:70",
        "max-width:260px",
        "padding:6px 10px",
        "border-radius:6px",
        "background:var(--leaf-deep)",
        "color:var(--on-dark)",
        "font:600 13px/1.4 var(--font-mono), ui-monospace, monospace",
        "letter-spacing:0.02em",
        "box-shadow:var(--shadow-lift)",
        "pointer-events:none",
      ].join(";");
      document.body.appendChild(tip);
      placeTip(tip, element);

      timersRef.current.push(
        window.setTimeout(() => placeTip(tip, element), reduced ? 0 : 420),
        window.setTimeout(() => {
          element.style.outline = previousOutline;
          element.style.outlineOffset = previousOutlineOffset;
          element.style.boxShadow = previousBoxShadow;
          element.removeAttribute("data-assistant-highlighted");
          tip.remove();
        }, HIGHLIGHT_DURATION_MS),
      );

      setAnnouncement(t("assistant.actionPointing", { target: label }));
    }

    async function run() {
      window.dispatchEvent(new CustomEvent("vis:assistant-action"));
      for (const action of actionSet.actions) {
        if (isCancelled()) return;
        if (action.type === "navigate") {
          const description = describeAssistantAction(action);
          const label = t(description?.labelKey ?? "nav.inventory");
          setAnnouncement(t("assistant.actionOpening", { target: label }));
          if (window.location.pathname !== action.path) {
            router.push(action.path);
            await wait(160);
          }
        } else {
          await runHighlight(action);
        }
      }
      if (!isCancelled()) acknowledge(actionSet.id);
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [pending, acknowledge, router, reduced, t, resetCues]);

  return (
    <p role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  );
}
