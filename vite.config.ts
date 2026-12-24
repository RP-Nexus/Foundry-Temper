import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// Builds the module's browser bundle. `core` is a separate entry so the runner can also be smoke
// tested in plain Node (see test/smoke.mjs) without Foundry.
export default defineConfig({
  plugins: [vue()],
  define: {
    "process.env.NODE_ENV": '"production"',
    __VUE_OPTIONS_API__: false,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    lib: {
      entry: { temper: "src/main.ts", core: "src/core.ts" },
      formats: ["es"],
      fileName: (_format, name) => `${name}.js`
    }
  }
});
