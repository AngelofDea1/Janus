import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter-tight)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-inter-tight)", "ui-sans-serif", "system-ui", "sans-serif"],
        heading: ["var(--font-sora)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        background: "rgb(var(--theme-bg))",
        foreground: "rgb(var(--theme-foreground))",
        panel: "rgb(var(--theme-panel))",
        panel2: "rgb(var(--theme-panel-2))",
        accentHover: "rgb(var(--theme-accent-hover))",
        gain: "#34d399",
        borderLine: "rgb(var(--theme-border))",
        muted: "rgb(var(--theme-muted))",
      },
    },
  },
  plugins: [],
};

export default config;
