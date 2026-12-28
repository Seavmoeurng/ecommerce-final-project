import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"),
        card: token("card"),
        surface: token("surface"),
        hover: token("hover"),
        line: token("line"),
        field: token("field"),
        ink: token("ink"),
        muted: token("muted"),
        brand: token("brand"),
        "brand-hover": token("brand-hover"),
        "brand-ink": token("brand-ink"),
        "brand-soft": token("brand-soft"),
        danger: token("danger"),
        "danger-soft": token("danger-soft"),
        success: token("success"),
        "success-soft": token("success-soft"),
        warning: token("warning"),
        "warning-soft": token("warning-soft"),
        rating: token("rating"),
        night: token("night"),
        "night-raised": token("night-raised"),
        "night-line": token("night-line"),
        "night-accent": token("night-accent"),
      },
      fontFamily: {
        sans: ["var(--font-inter)", "var(--font-khmer)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "var(--font-khmer)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      maxWidth: {
        container: "1340px",
      },
    },
  },
  plugins: [],
};

export default config;
