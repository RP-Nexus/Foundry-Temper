import { defineConfig } from "vite";

// Builds the Vite plugin (plugin/vite-plugin.mjs) into one Node file with istanbul bundled in, at
// the module's root next to module.json (not in dist), so a system can load it from the installed
// module without installing anything. `vite` itself stays
// external: the system's own Vite loads the plugin.
export default defineConfig({
  ssr: { noExternal: true },
  build: {
    ssr: "plugin/vite-plugin.mjs",
    outDir: ".",
    emptyOutDir: false,
    sourcemap: false,
    minify: false,
    rolldownOptions: {
      output: { format: "es", entryFileNames: "vite-plugin.mjs" }
    }
  }
});
