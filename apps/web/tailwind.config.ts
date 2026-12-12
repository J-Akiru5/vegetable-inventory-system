import type { Config } from "tailwindcss";

const withAlpha = (token: string) => `rgb(var(${token}) / <alpha-value>)`;

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: withAlpha("--ink-rgb"),
        "ink-soft": withAlpha("--ink-soft-rgb"),
        paper: withAlpha("--paper-rgb"),
        raised: withAlpha("--paper-raised-rgb"),
        line: withAlpha("--line-rgb"),
        "line-strong": withAlpha("--line-strong-rgb"),
        leaf: withAlpha("--leaf-rgb"),
        "leaf-deep": withAlpha("--leaf-deep-rgb"),
        celery: withAlpha("--celery-rgb"),
        carrot: withAlpha("--carrot-rgb"),
        beet: withAlpha("--beet-rgb"),
        sky: withAlpha("--sky-rgb"),
        muted: withAlpha("--muted-rgb"),
        "on-dark": withAlpha("--on-dark-rgb"),
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.2rem" }],
        sm: ["0.9375rem", { lineHeight: "1.5rem" }],
        base: ["1rem", { lineHeight: "1.6" }],
        xl: ["1.375rem", { lineHeight: "1.75rem" }],
        "3xl": ["2rem", { lineHeight: "1.1" }],
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "8px",
        lg: "12px",
      },
      boxShadow: {
        lift: "var(--shadow-lift)",
      },
    },
  },
  plugins: [],
};

export default config;
