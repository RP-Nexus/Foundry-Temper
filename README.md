# Temper

Vitest-style tests that run inside Foundry VTT. A system or module registers its test files with
Temper (see `src/main.ts`) and runs them from the Temper tab in the sidebar.

## Coverage

Coverage needs the package's code served instrumented by its Vite dev server. Temper builds a Vite
plugin for that into one self-contained file, `vite-plugin.mjs`, in the module's folder next to
`module.json` (nothing to install). In the
package's `vite.config.js`, load it from the installed module and add it to `plugins`:

```js
const plugin = resolve(process.env.TEMPER_DIR || "path/to/Data/modules/temper", "vite-plugin.mjs");
const temperCoverage = existsSync(plugin) ? (await import(pathToFileURL(plugin).href)).default : () => [];
// plugins: [..., temperCoverage()]
```

Open Foundry through the dev server and flip **Coverage** in the Temper tab: the server starts
instrumenting, Foundry reloads, and the next run reports lines, statements, branches and functions
per file, with a line-by-line source view. Instrumenting starts off, is never part of a build, and
only touches `src/**/*.ts` outside tests (pass `exclude` to change that).
