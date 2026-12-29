import tailwindcssAnimate from "tailwindcss-animate";

const token = (name) => `hsl(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  prefix: "",
  theme: {
    // Mobile-first: phones by default, `sm` for large phones and small tablets, `lg` for the desktop rail.
    screens: {
      sm: "600px",
      lg: "1024px",
    },
    // Six-step type scale. Sizes outside this set are intentionally unavailable.
    fontSize: {
      xs: ["0.75rem", { lineHeight: "1rem" }],
      sm: ["0.8125rem", { lineHeight: "1.125rem" }],
      base: ["0.9375rem", { lineHeight: "1.375rem" }],
      lg: ["1.0625rem", { lineHeight: "1.5rem" }],
      xl: ["1.375rem", { lineHeight: "1.75rem" }],
      display: ["2.5rem", { lineHeight: "2.75rem", letterSpacing: "-0.02em" }],
    },
    fontFamily: {
      sans: ['"IBM Plex Sans"', '"Segoe UI"', "system-ui", "sans-serif"],
      mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
    },
    borderRadius: {
      none: "0",
      sm: "4px",
      DEFAULT: "8px",
      md: "8px",
      lg: "14px",
      full: "9999px",
    },
    boxShadow: {
      none: "none",
      DEFAULT: "var(--shadow-elevated)",
      elevated: "var(--shadow-elevated)",
    },
    extend: {
      colors: {
        background: token("background"),
        foreground: token("foreground"),
        surface: {
          DEFAULT: token("surface"),
          2: token("surface-2"),
        },
        border: token("border"),
        input: token("input"),
        ring: token("ring"),
        primary: {
          DEFAULT: token("primary"),
          foreground: token("primary-foreground"),
          soft: token("primary-soft"),
        },
        hero: { DEFAULT: token("hero"), line: token("hero-line") },
        positive: { DEFAULT: token("positive"), soft: token("positive-soft") },
        caution: { DEFAULT: token("caution"), soft: token("caution-soft") },
        negative: { DEFAULT: token("negative"), soft: token("negative-soft") },
        muted: {
          DEFAULT: token("surface-2"),
          foreground: token("muted-foreground"),
        },
        subtle: token("subtle-foreground"),
        // shadcn aliases so Radix primitives read the same tokens.
        card: { DEFAULT: token("surface"), foreground: token("foreground") },
        popover: { DEFAULT: token("surface"), foreground: token("foreground") },
        secondary: {
          DEFAULT: token("surface-2"),
          foreground: token("foreground"),
        },
        accent: { DEFAULT: token("surface-2"), foreground: token("foreground") },
        destructive: {
          DEFAULT: token("negative"),
          foreground: token("primary-foreground"),
        },
        category: {
          1: token("cat-1"),
          2: token("cat-2"),
          3: token("cat-3"),
          4: token("cat-4"),
          5: token("cat-5"),
          6: token("cat-6"),
          7: token("cat-7"),
          8: token("cat-8"),
        },
      },
      spacing: {
        "safe-b": "env(safe-area-inset-bottom)",
      },
      keyframes: {
        "sheet-in": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
        "sheet-out": {
          from: { transform: "translateY(0)" },
          to: { transform: "translateY(100%)" },
        },
      },
      animation: {
        "sheet-in": "sheet-in 180ms cubic-bezier(0.22, 1, 0.36, 1)",
        "sheet-out": "sheet-out 150ms ease-in",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
