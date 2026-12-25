# Temper API changelog

The version here is the API version (`API_VERSION` in `src/version.ts`), not the module's. It only
changes for a breaking, non-backward-compatible change to a released version (see `src/version.ts`).
Nothing has been released yet, so everything so far is part of 1.0.0.

## 1.0.0 (not yet released)

- `register({ id, apiVersion, files })`, `run(options)`, `results()`, `onChange(listener)`, `packages()`, `refused()`, `isCompatible(version)`, `version`.
- `register({ ..., testTimeout })`: the default time one of the package's tests may take, in milliseconds (5000 when left out); a run of several packages uses the longest, a `testTimeout` given to `run()` overrides it, and coverage's 20 s default applies when it is longer.
- `run()` options: `packageIds`, `files` (exact names as the results show them, "<package id>:<path>"), `testIds`, `fileFilter`, `namePattern`, `testTimeout`. A run of part of the tests keeps the earlier results of everything it did not run, and `run()` resolves with the totals for all of it.
- The summary has `passed`, `failed`, `skipped` (only what was skipped on purpose), `pending` (not finished) `failures`, and `skips` (each skipped test with the reason it gave through `ctx.skip(condition, "reason")`, when it gave one). The results show the reason under a skipped test and **Copy skipped** copies them all.
- When coverage is on, a run ends with one console line giving the total percentage first (`Temper | Total coverage: 21.1% (statements 20.4% · branches 14.2% · functions 24.4%)`); the results' coverage line and the saved report lead with it too.
- Test files use `describe`, `it`, `test`, `expect`, `beforeAll`, `afterAll`, `beforeEach` and `afterEach` as globals while a run is in progress.
- `temperReady` fires once at `init`; the API is also on `globalThis.temper` as soon as the module's script runs.
- A loader must return a freshly evaluated module on every run (a cached module registers nothing; the run reports that file as failed).
- Component tests: a registered file with ".component." in its name (`panel.component.foundry.test.ts`) is a component test. `componentTests()`, `setComponentTests(on)` and `componentTestFileCount()` read and set the switch in the Temper tab (on by default, kept in the browser); `run({ skipComponentTests })` is what the switch passes. A file that is switched off is never loaded, so a package without `@vue/test-utils` installed is not affected. Temper does not depend on it.
- `register({ ..., coverageLibraries })`: an optional loader returning `{ libCoverage, traceMapping }` (`istanbul-lib-coverage` and `@jridgewell/trace-mapping`), so the package installs the libraries coverage reads with and Temper bundles none. Asked for only when a run finds coverage on. `coverageMissing()` returns what the package still has to install (the dev server reports a missing `istanbul-lib-instrument`).
- Coverage also counts Vue components: the plugin instruments a `.vue` file's own module (script and compiled template), and the lines are reported against the `.vue` source.
- Coverage: `coverage()`, `coverageAvailable()`, `coverageData()`, `coverageSwitchable()` and `setCoverage(on)`. Coverage needs the dev server to serve the code instrumented: Temper's Vite plugin (`vite-plugin.mjs` in the module's folder; the package installs `istanbul-lib-instrument` itself) does that, and the coverage switch in the Temper tab turns it on and off through `/__temper/coverage`, then reloads the page (modules already loaded stay as they were). It does not run any tests itself. Coverage counts everything since the page loaded (a run never resets it): clearing the counters at the start of a run would also wipe what ran while the code loaded, and report declarations and constants as never run.
