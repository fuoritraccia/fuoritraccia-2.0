/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}"],
  theme: {
    extend: {
      colors: {
        void: "#06060a",
        ink: "#0c0c11",
        accent: {
          DEFAULT: "rgb(var(--accent-color-rgb) / <alpha-value>)",
          hover: "var(--accent-hover)",
        },
      },
      fontFamily: {
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
