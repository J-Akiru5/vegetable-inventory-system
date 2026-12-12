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
        leaf: withAlpha("--leaf-rgb"),
        "leaf-deep": withAlpha("--leaf-deep-rgb"),
        celery: withAlpha("--celery-rgb"),
        carrot: withAlpha("--carrot-rgb"),
        beet: withAlpha("--beet-rgb"),
        sky: withAlpha("--sky-rgb"),
        muted: withAlpha("--muted-rgb"),
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "8px",
        lg: "12px",
      },
      boxShadow: {
        lift: "0 1px 0 rgba(20,32,26,0.06), 0 8px 24px rgba(20,32,26,0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
