import { defineConfig } from "vitest/config";
import path from "node:path";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";

export default defineConfig({
  plugins: [
    react(),
    svgr({
      svgrOptions: {
        svgProps: { "aria-hidden": "true" },
      },
      include: "**/*.svg?react",
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    globals: false,
    setupFiles: ["./src/test/setup.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/lib/**", "functions/**"],
    server: {
      deps: {
        // The coachmarks library imports its own CSS file, which Node can't
        // load. Let Vitest process the package, as it does the app's code.
        inline: ["@concord-consortium/coachmarks"],
      },
    },
  },
});
