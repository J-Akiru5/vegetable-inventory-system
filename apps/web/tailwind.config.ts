import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        "ink-soft": "var(--ink-soft)",
        paper: "var(--paper)",
        raised: "var(--paper-raised)",
        line: "var(--line)",
        leaf: "var(--leaf)",
        "leaf-deep": "var(--leaf-deep)",
        celery: "var(--celery)",
        carrot: "var(--carrot)",
        beet: "var(--beet)",
        sky: "var(--sky)",
        muted: "var(--muted)",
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
