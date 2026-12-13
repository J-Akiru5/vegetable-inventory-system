"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type ThemeChoice = "light" | "dark" | "system";

interface ThemeContextValue {
  theme: ThemeChoice;
  resolved: "light" | "dark";
  setTheme: (theme: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isChoice(value: string | undefined | null): value is ThemeChoice {
  return value === "light" || value === "dark" || value === "system";
}

function resolve(choice: ThemeChoice): "light" | "dark" {
  if (choice === "dark") return "dark";
  if (choice === "light") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(resolved: "light" | "dark"): void {
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolved === "dark" ? "#0f1712" : "#f4f1e6");
}

function persist(choice: ThemeChoice): void {
  // biome-ignore lint/suspicious/noDocumentCookie: a first-party preference cookie avoids a theme flash on reload.
  document.cookie = `vis_theme=${choice}; path=/; max-age=31536000; samesite=lax`;
  try {
    window.localStorage.setItem("vis-theme", choice);
  } catch {
    // Cookie is the durable fallback.
  }
}

export function ThemeProvider({
  initialTheme = "system",
  children,
}: {
  initialTheme?: ThemeChoice;
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemeChoice>(initialTheme);
  // The server cannot know the OS preference, so the first client render must
  // match the server's cookie-derived value. The effect below applies the real
  // system preference after hydration without a mismatch.
  const [resolved, setResolved] = useState<"light" | "dark">(
    initialTheme === "dark" ? "dark" : "light",
  );

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem("vis-theme");
    } catch {
      stored = null;
    }
    const next = isChoice(stored) ? stored : initialTheme;
    setThemeState(next);
    const actual = resolve(next);
    setResolved(actual);
    apply(actual);
  }, [initialTheme]);

  useEffect(() => {
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const actual = resolve("system");
      setResolved(actual);
      apply(actual);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  const setTheme = useCallback((next: ThemeChoice) => {
    if (!isChoice(next)) return;
    setThemeState(next);
    const actual = resolve(next);
    setResolved(actual);
    apply(actual);
    persist(next);
  }, []);

  const value = useMemo(() => ({ theme, resolved, setTheme }), [theme, resolved, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
