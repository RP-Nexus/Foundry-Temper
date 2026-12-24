# Temper API changelog

The version here is the API version (`API_VERSION` in `src/version.ts`), not the module's. It only
changes for a breaking, non-backward-compatible change to a released version (see `src/version.ts`).
Nothing has been released yet, so everything so far is part of 1.0.0.

## 1.0.0 (not yet released)

- `register({ id, apiVersion, files })`, `run(options)`, `results()`, `onChange(listener)`, `packages()`, `refused()`, `isCompatible(version)`, `version`.
- `run()` options: `packageIds`, `files` (exact names as the results show them, "<package id>:<path>"), `testIds`, `fileFilter`, `namePattern`, `testTimeout`. A run of part of the tests keeps the earlier results of everything it did not run, and `run()` resolves with the totals for all of it.
- The summary has `passed`, `failed`, `skipped` (only what was skipped on purpose), `pending` (not finished) and `failures`.
- Test files use `describe`, `it`, `test`, `expect`, `beforeAll`, `afterAll`, `beforeEach` and `afterEach` as globals while a run is in progress.
- `temperReady` fires once at `init`; the API is also on `globalThis.temper` as soon as the module's script runs.
- A loader must return a freshly evaluated module on every run (a cached module registers nothing; the run reports that file as failed).
- Coverage: `coverage()`, `coverageAvailable()`, `coverageData()`, `coverageSwitchable()` and `setCoverage(on)`. Coverage needs the dev server to serve the code instrumented: Temper's Vite plugin (`vite-plugin.mjs` in the module's folder, one self-contained file) does that, and the coverage switch in the Temper tab turns it on and off through `/__temper/coverage`, then reloads the page (modules already loaded stay as they were). It does not run any tests itself. Coverage counts everything since the page loaded (a run never resets it): clearing the counters at the start of a run would also wipe what ran while the code loaded, and report declarations and constants as never run.
