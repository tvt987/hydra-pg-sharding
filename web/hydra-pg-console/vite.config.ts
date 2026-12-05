import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    target: "esnext",
    rollupOptions: {
      output: {
        manualChunks(id) {
          const n = id.split("\\").join("/");
          if (
            n.includes("node_modules/three/") ||
            n.includes("/src/graphics/") ||
            n.includes("/src/components/HydraAstrolabeStage")
          ) {
            return "graphics-aaa";
          }
          if (
            n.includes("node_modules/react/") ||
            n.includes("node_modules/react-dom/") ||
            n.includes("node_modules/scheduler/") ||
            n.includes("node_modules/lucide-react/")
          ) {
            return "vendor-react";
          }
          if (n.includes("/src/engine/")) {
            return "engine-core";
          }
          if (
            n.includes("/src/components/WorkbenchDeep") ||
            n.includes("/src/components/TabMvccLab") ||
            n.includes("/src/components/TabSqlPlanner") ||
            n.includes("/src/components/TabDdlExport") ||
            n.includes("/src/components/ShardLoadChart") ||
            n.includes("/src/components/MvccBloatChart")
          ) {
            return "workbench-deep";
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
});
