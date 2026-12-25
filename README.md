# Temper

Vitest-style tests that run **inside Foundry VTT**, against the real `game`, real documents and the
real sheets. A system or module registers its test files with Temper; you run them from the Temper
tab in the sidebar (GM only) or from the console. Two optional features can be switched on from the
tab, each needing a few packages that **your package installs** (Temper carries none of them):
[component tests](#component-tests) and [coverage](#coverage).

- Foundry v14.
- Test files use the Vitest API: `describe`, `it`, `test`, `expect` (every Vitest matcher),
  `beforeAll`, `afterAll`, `beforeEach`, `afterEach`, plus `.skip`, `.todo`, `.only`, `.each`.
- The runner is `@vitest/runner` and `@vitest/expect`, running in the browser. There is no
  Node-side Vitest, no mocking (`vi`) and no snapshot support.

## Contents

1. [Install](#install)
2. [Run tests](#run-tests)
3. [Write tests](#write-tests)
4. [Register a package's tests](#register-a-packages-tests)
5. [Optional features: what to install](#optional-features-what-to-install)
6. [Component tests](#component-tests)
7. [Coverage](#coverage)
8. [Console API](#console-api)
9. [Developing Temper itself](#developing-temper-itself)

## Install

Temper is a module, not a system. Put (or link) the folder at `Data/modules/temper` and enable it in
your world. Its `module.json` loads `dist/temper.js`, so run `npm install && npm run build` once if
`dist/` is missing.

For development on Windows, `linkDevEnv.bat` makes a junction from the Foundry data folder to this
folder (edit the path in it if your data folder differs); `unlinkDevEnv.bat` removes it.

## Run tests

Open the **Temper** tab (flask icon, after Settings in the sidebar). It is also reachable through
*Game Settings → Configure Settings → Temper → Open Temper*, or with `game.modules.get("temper").open()`.

The tab shows a tree: **package → file → `describe` group → test**.

| Control | Does |
| --- | --- |
| **Run all** | Runs every registered test. |
| **Run failed** | Runs only the tests that failed last time. |
| Run button on any row | Runs just that package, file, group or single test. |
| Failed test row | Click to copy its name and every error, with diff and stack. |

Notes:

- Running part of the tests **keeps the earlier results** of everything it did not run.
- A call to run while a run is going joins that run; runs never overlap.
- Failures are also logged to the browser console in full as they happen (`Temper | ✘ …`).
- The summary line reads `N passed, N failed, N skipped`, plus `N to run` while a run is in
  progress. *Skipped* only means skipped on purpose (`it.skip`, `it.todo`, or a test that skips itself).
- A skipped test shows a grey ○. When it said why, the reason is shown under it, and **Copy skipped**
  copies every skipped test with its reason, one per line. To give a reason, skip from inside the test
  or a `beforeEach`: `ctx.skip(condition, "why")` (`it("…", ctx => { ctx.skip(busy, "a missile is in flight"); … })`).
  `it.skip` and `describe.skip` have nowhere to put a reason, so those show a bare ○.

## Write tests

A test file is an ordinary module. While a run is in progress the Vitest names are globals, so no
imports are needed:

```ts
// my-feature.foundry.test.ts
describe("a character's damage bonus", () => {
  let actor: Actor;

  beforeAll(async () => {
    actor = await Actor.create({ name: "Temper scratch", type: "character" });
  });

  afterAll(async () => {
    await actor?.delete();
  });

  it("starts at zero", () => {
    expect(actor.system.bonuses.damage).toBe(0);
  });

  it.each([
    [16, 1],
    [20, 3]
  ])("an attribute of %i gives %i", (attribute, bonus) => {
    expect(bonusFor(attribute)).toBe(bonus);
  });
});
```

For editor types in a TypeScript project add `/// <reference types="vitest/globals" />` to the file
(or `"types": ["vitest/globals"]` in `tsconfig`). Those types are only for your editor: at runtime
Temper supplies the globals.

Things to know:

- **Tests run in your live world.** Anything a test creates, it must delete (clean up in `afterAll`
  or `afterEach`). Use throwaway names so a crashed run is easy to spot and remove.
- **Foundry prepares documents asynchronously** after an update. Wait a beat before reading derived
  data: `await new Promise(r => setTimeout(r, 50))`.
- **The default timeout is 5 s per test and 10 s per hook** (a hook never gets less than a test does). A package can set its own default with `register({ ..., testTimeout })` (a run of several packages uses the longest). Pass `{ testTimeout }` to `run()` to
  change it, or give one test its own: `it("slow", async () => {…}, 20000)`.
- A `beforeAll` or `afterAll` that throws (or times out) fails its group: the error shows under the group, and the tests that never ran are skipped with that as their reason.
- Tests run in order, one at a time, and are not shuffled. Hooks stack as in Vitest.
- A file that registers no tests is reported as a failure. This catches a cached module that did not
  execute a second time (see `importFresh` below).
- `it.only` is honoured.

## Register a package's tests

Temper finds tests only from packages that register them. A package gives Temper its **id**, an
optional **label**, the **API version** it was written against, and a map of
**file path → loader**.

```ts
const API = "1.0.0";

function register(temper) {
  const files = {};
  for (const path of Object.keys(import.meta.glob("./**/*.foundry.test.ts"))) {
    files[path] = () => importFresh(path);
  }
  const result = temper.register({
    id: "my-system",
    label: "My System",
    apiVersion: API,
    files,
    // Only for coverage (see below); leave it out if you don't use it
    coverageLibraries: import.meta.env.DEV ? () => import("./coverage-libraries") : undefined
  });
  if (!result.ok) console.warn(`Temper refused the tests: ${result.reason}`);
}

// Whichever side loads first
const temper = globalThis.temper;
if (temper) register(temper);
else Hooks.once("temperReady", register);
```

Why both branches: Temper puts its API on `globalThis.temper` as soon as its script runs, and fires
the `temperReady` hook once at `init`. A package that loads before `init` waits for the hook. A
package served by a dev server usually loads after `init`, so the hook has already fired and it
finds `globalThis.temper` instead.

### Loaders must return a fresh module

A test file registers its tests by *executing*. The browser executes a module only once per URL, so
a second run would find nothing. Add a cache-busting query string:

```ts
function importFresh(path: string): Promise<unknown> {
  const url = new URL(path, import.meta.url);
  url.searchParams.set("temper", String(Date.now()));
  return import(/* @vite-ignore */ url.href);
}
```

### Keep tests out of production builds

Gate the glob so a release bundle ships no tests:

```ts
const found = import.meta.env.DEV ? import.meta.glob("./**/*.foundry.test.ts") : {};
```

Under a production build `import.meta.env.DEV` is false, the glob is dropped and nothing is bundled.

### Versioning and refusal

`apiVersion` is checked when you register. A different **major** version, or a **minor** newer than
the installed Temper, is refused with a message instead of failing in a confusing way. Re-registering
the same `id` replaces the old entry (this is what hot reload does). Check the outcome with
`register()`'s return value, `temper.refused()`, or `temper.isCompatible("1.0.0")`.

The refusal also shows in the Temper tab. The API version is independent of the module's version; see
[CHANGELOG.md](CHANGELOG.md).

## Optional features: what to install

Temper bundles only the test runner. The two optional features use libraries that your package
installs as **dev dependencies**, so a package that doesn't use a feature installs nothing for it.
Switches for both are in the **Features** list at the top of the Temper tab.

| Feature | Install in your package | Also needed |
| --- | --- | --- |
| Component tests | `@vue/test-utils` | name the files `*.component.*` |
| Coverage | `istanbul-lib-instrument`, `istanbul-lib-coverage`, `@jridgewell/trace-mapping` | the plugin in your `vite.config`, and a `coverageLibraries` loader in `register()` |

```
npm install --save-dev @vue/test-utils
npm install --save-dev istanbul-lib-instrument istanbul-lib-coverage @jridgewell/trace-mapping
```

Both libraries are only loaded by the dev server. Keep them out of production builds the same way as
the tests (see [Keep tests out of production builds](#keep-tests-out-of-production-builds)).

## Component tests

Tests that mount a Vue component and click on it are kept apart: give the file `.component.` in its
name (`skills-tab.component.foundry.test.ts`). The Temper tab then shows a **Component tests**
switch (on by default, remembered in the browser). When it's off those files are left out of every
run and never even loaded. Temper doesn't depend on `@vue/test-utils`: your package installs it and
imports it in those files, and a package that doesn't have it is never affected.

```ts
// skills-tab.component.foundry.test.ts
import { mount } from "@vue/test-utils";
import SkillsTab from "@src/SkillsTab.vue";

it("lists the skills", () => {
  const wrapper = mount(SkillsTab, { props: { skills: ["Climb"] } });
  expect(wrapper.text()).toContain("Climb");
});
```

The component is mounted in Foundry's own page, so it can use the real `game`, documents and
styles. Components that need app plugins (Pinia, PrimeVue, …) get them through `mount`'s
`global.plugins` option; a small `mountComponent()` helper in your tests keeps that in one place.
Unmount what you mount (`wrapper.unmount()`) in `afterEach`.

## Coverage

Coverage tells you which lines, statements, branches and functions of your code ran. It needs your
package's TypeScript to be served **instrumented**, which only works through a **Vite dev server**
with Temper's plugin. It never touches a build.

### 1. Install the libraries

```
npm install --save-dev istanbul-lib-instrument istanbul-lib-coverage @jridgewell/trace-mapping
```

`istanbul-lib-instrument` runs in the dev server and instruments your code. The other two run in
the browser and read the counters back; you hand them to Temper in step 3.

### 2. Add the plugin to your `vite.config`

The plugin is `vite-plugin.mjs`, in the module folder next to `module.json`. Load it from the
installed module:

```js
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const plugin = resolve(process.env.TEMPER_DIR || "path/to/Data/modules/temper", "vite-plugin.mjs");
const temperCoverage = existsSync(plugin)
  ? (await import(pathToFileURL(plugin).href)).default
  : () => [];

export default {
  plugins: [/* …, */ temperCoverage()]
};
```

If Temper is not found the fallback returns no plugins, so the config still works without it. If
`istanbul-lib-instrument` is not installed the plugin loads but does nothing: the Coverage switch
says what to install.

Options: `temperCoverage({ exclude: [/regex/, …] })`. By default it instruments `src/**/*.ts` and the Vue components (`src/**/*.vue`, script and template) of the
Vite root and leaves out `test`/`tests` folders, `*.test.ts`, `*.d.ts` and `node_modules`. Passing
`exclude` replaces that list.

### 3. Hand Temper the browser libraries

Temper doesn't carry `istanbul-lib-coverage` or `@jridgewell/trace-mapping`; your package provides
them through `register()`. Put them in one small file that only the dev server loads:

```ts
// coverage-libraries.ts
import libCoverage from "istanbul-lib-coverage";
import * as traceMapping from "@jridgewell/trace-mapping";
export { libCoverage, traceMapping };
```

and give `register()` a loader for it (the `DEV` check keeps both libraries out of a release build):

```ts
temper.register({
  id: "my-system",
  apiVersion: API,
  files,
  coverageLibraries: import.meta.env.DEV ? () => import("./coverage-libraries") : undefined
});
```

Temper asks for them only when a run finds coverage on. If no package provides them, the coverage
area says so.

### 4. Use it

1. Open Foundry **through the Vite dev server** (not the plain Foundry port).
2. In the Temper tab, flip **Coverage** on. The server starts instrumenting and Foundry reloads once.
3. Run the tests.
4. Open the **Coverage** summary: totals for lines, statements, branches and functions, then a table
   per file (worst first, filterable). Click a file for a line-by-line source view of what ran.
5. **Copy report** / **Save report** produce a Markdown list of the gaps, per file: lines that never
   ran, lines only partly run, and functions never called, with the files missing the most first. It
   is meant for deciding what to test next (or for handing to a tool). *Save report* writes
   `temper-coverage.md`.

If the switch is missing, the tab says why: Foundry was not opened through a dev server that uses
Temper's plugin. If `istanbul-lib-instrument` isn't installed the plugin loads but does nothing, and
the switch says what to install.

### Things to know about coverage

- **It counts everything since the page loaded, not just the last run.** Each run adds to the
  previous one; reload the page (or toggle the switch) to start over. A run deliberately does not
  reset the counters, because that would also erase what ran while the code loaded and report
  declarations and constants as never run.
- Instrumenting is slower, so it **starts off** every time the dev server starts.
- Modules already loaded stay as they were when the switch flips, hence the reload.
- The switch talks to `/__temper/coverage` on the dev server. `POST` needs an `x-temper: 1` header,
  so another website cannot flip it.
- A coverage problem never loses your test results; it is shown in the coverage area instead.

## Console API

The whole public surface is on `globalThis.temper` (also `game.modules.get("temper").api`).

```js
const temper = globalThis.temper;

await temper.run();                                    // everything
await temper.run({ packageIds: ["my-system"] });       // one package
await temper.run({ fileFilter: "attacks" });           // files whose path contains this text
await temper.run({ namePattern: /initiative/i });      // tests whose full name matches
await temper.run({ files: ["my-system:./attacks.foundry.test.ts"] });
await temper.run({ testIds: ["…"] });                  // ids as the results show them
await temper.run({ testTimeout: 15000 });
await temper.run({ skipComponentTests: true });        // leave out the *.component.* files
```

`run()` resolves with `{ total, passed, failed, skipped, pending, failures, skips }` for everything shown in
the results, and never throws for a failing test. `failures` is `[{ name, message }]`, and `skips` is `[{ name, reason? }]` (the reason is only there when the test gave one). `files` are
named `"<package id>:<path>"`, exactly as the results show them.

| Member | Returns |
| --- | --- |
| `version` | API version (semver), not the module's. |
| `register(pkg)` | `{ ok: true }` or `{ ok: false, reason }`. |
| `isCompatible(version)` | Whether a package written for that API version can use this Temper. |
| `packages()` / `refused()` | Registered package ids / packages refused, with reasons. |
| `run(options?)` | Summary (see above). |
| `results()` | Live result trees of the current or last run, or `null`. |
| `onChange(listener)` | Subscribes to result changes; returns the unsubscribe function. |
| `componentTests()` / `setComponentTests(on)` | Are component test files switched on / switch them (on by default, kept in the browser). |
| `componentTestFileCount()` | How many registered files are component tests. |
| `coverageSwitchable()` | Can coverage be switched from here (dev server with the plugin)? |
| `setCoverage(on)` | Turns instrumenting on or off, then reloads. Rejects with the reason if it cannot. |
| `coverageMissing()` | What the package must install before coverage works (from the dev server), or empty. |
| `coverageAvailable()` | Was the code instrumented? |
| `coverage()` | Totals and per-file figures, or `null` before a run or without instrumenting. |
| `coverageError()` | Why coverage could not be worked out; empty when fine. |
| `coverageReport()` | The gaps as Markdown, or `null`. |
| `coverageData()` | Raw istanbul data, for another tool. |

Handy from the console after a run:

```js
temper.coverageReport()                    // what to test next
temper.results()                           // the trees
const stop = temper.onChange(() => console.log(temper.results()));
```

## Developing Temper itself

```
npm install
npm run build        # builds dist/ (the module); vite-plugin.mjs is plain source, not built
npm run dev          # vite build --watch for the module bundle only
npm run typecheck    # vue-tsc --noEmit
node test/smoke.mjs  # after a build: checks the runner core in plain Node, no Foundry
```

| Path | What |
| --- | --- |
| `src/main.ts` | Module entry: puts the API on `globalThis.temper`, adds the sidebar tab, fires `temperReady`. |
| `src/api.ts` | The public, versioned API. Changing it can mean bumping `API_VERSION`. |
| `src/core.ts` | The Vitest runner wrapper and `summarize`. |
| `src/registry.ts`, `src/version.ts` | Package registration and version compatibility. |
| `src/coverage*.ts` | Coverage data, report text and the dev-server switch. |
| `src/ui/` | The Vue results tab. |
| `src/coverage-libs.ts` | Where the libraries a package provides for coverage are held. |
| `src/features.ts` | The optional-feature switches (component tests). |
| `vite-plugin.mjs` | The Vite plugin: plain Node source, loads `istanbul-lib-instrument` from the package being served. |

`dist/` is git-ignored; `vite-plugin.mjs` at the root is committed because systems load it from the
module folder. Temper's own devDependencies include the coverage libraries for their types and for
`test/smoke.mjs`; they are not bundled. `API_VERSION` only changes for a breaking change to an already-released API; add a
section to [CHANGELOG.md](CHANGELOG.md) when it does.

## License

Temper is released under the [MIT License](LICENSE). `dist/` bundles third-party packages (the test
runner and Vue) under their own licences: see [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt),
which must be shipped alongside it. `vite-plugin.mjs` bundles nothing.
