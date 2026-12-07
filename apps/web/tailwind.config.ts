import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        hq: {
          bg: "#0b0e14",
          surface: "#121722",
          card: "#171e2c",
          border: "#253044",
          amber: "#f59e0b",
          teal: "#34acb2",
          red: "#ef4444",
          green: "#22c55e",
        },
      },
    },
  },
  plugins: [],
};

export default config;
