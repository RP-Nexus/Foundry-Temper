import { packageTimeout, runTests, summarize } from "./core";
import { coverageAvailable, coverageData, coverageSummary } from "./coverage";
import { loadCoverageLibs } from "./coverage-libs";
import type { CoverageSummary } from "./coverage";
import { coverageReport, totalCoverageLine } from "./coverage-report";
import { mergeResults } from "./merge";
import type { File, RunOptions, Summary } from "./core";
import { getPackages, getRefused, registerPackage } from "./registry";
import type { TestPackage } from "./registry";
import { API_VERSION, checkCompatibility } from "./version";
import { setState, subscribe, getState } from "./state";
import { setCoverageEnabled } from "./coverage-switch";
import { isComponentTestFile, setComponentTestsEnabled } from "./features";

/** How long a test may take when the code is instrumented for coverage (milliseconds) */
const INSTRUMENTED_TEST_TIMEOUT = 20000;

export type RegisterResult = { ok: true } | { ok: false; reason: string };

/**
 * The public, versioned surface. Anything not on this object is internal and may change without a
 * version bump. Changing anything here means bumping API_VERSION (see version.ts) and CHANGELOG.md.
 */
export interface TemperApi {
  /** Semver of this API (not of the module). */
  readonly version: string;
  /** Register a package's test files. Refused when `pkg.apiVersion` isn't compatible. */
  register(pkg: TestPackage): RegisterResult;
  /** Can a package written against this API version use this copy of Temper? */
  isCompatible(wanted: string): boolean;
  /**
   * Run registered tests (all, or only the given packages, files or tests); resolves with the totals
   * for everything shown in the results. Never throws for failing tests. A call during a run joins it.
   * `testTimeout` defaults to 5 seconds (or the longest `testTimeout` a package in the run registered
   * with), or 20 when coverage is on (instrumented code is slower), whichever is longer.
   */
  run(options?: Omit<RunOptions, "onUpdate">): Promise<Summary>;
  /** The live result trees of the current or last run, or null before any run. */
  results(): File[] | null;
  /** Subscribe to result changes; returns the unsubscribe function. */
  onChange(listener: () => void): () => void;
  /**
   * What the last run covered of the code that was instrumented, in total and file by file; null
   * until a run has finished or when the code wasn't instrumented (see coverageAvailable).
   * It counts everything that has run since the page loaded: loading the code itself (declarations,
   * constants) as well as the tests, and every run adds to the last. Reload the page to start over.
   */
  coverage(): CoverageSummary | null;
  /** Why the last run's coverage couldn't be worked out; empty when it could (or wasn't asked for). */
  coverageError(): string;
  /**
   * The gaps in the last run's coverage as Markdown text, for a person or a tool to decide what to
   * test next: per file, the lines that never ran, the lines only partly run, and the functions never
   * called. Null when there is no coverage yet.
   */
  coverageReport(): string | null;
  /** Was the code instrumented, so that a run has coverage to report? */
  coverageAvailable(): boolean;
  /** The raw coverage data (what the instrumented code counted), for another tool; null when not instrumented. */
  coverageData(): object | null;
  /** Can coverage be turned on from here? Only when Foundry is served by a dev server with Temper's Vite plugin. */
  coverageSwitchable(): boolean;
  /** What the package has to install before coverage can work (the instrumenter), or empty when nothing is missing. */
  coverageMissing(): string;
  /**
   * Turns coverage on or off: asks the dev server to serve the code instrumented (or not), then
   * reloads the page, because modules already loaded stay as they were. Rejects with the reason
   * when the server can't.
   */
  setCoverage(on: boolean): Promise<void>;
  /**
   * Are the component test files switched on? They are the registered files with ".component." in
   * their name (a.component.foundry.test.ts). On by default; when off they are left out of every run
   * and never loaded, so a package that doesn't have the Vue test tools installed isn't affected.
   */
  componentTests(): boolean;
  /** Switch the component test files on or off. Kept in this browser. */
  setComponentTests(on: boolean): void;
  /** How many registered files are component tests, on or off. */
  componentTestFileCount(): number;
  /** Ids of registered packages. */
  packages(): string[];
  /** Packages whose registration was refused, with the reason. */
  refused(): { id: string; reason: string }[];
}

export function createApi(): TemperApi {
  // The runner keeps its collection state in module globals, so two runs must never overlap
  let inFlight: Promise<Summary> | null = null;

  return {
    version: API_VERSION,

    register(pkg) {
      const error = registerPackage(pkg);
      // A package can register after the tab has drawn (a dev-server system loads late, more so
      // when its code is instrumented): tell the tab so it lists the package
      setState({});
      return error === null ? { ok: true } : { ok: false, reason: error };
    },

    isCompatible: wanted => checkCompatibility(wanted).ok,

    run(options = {}) {
      // A second request while one is running gets that run's result
      if (inFlight) return inFlight;
      setState({ running: true });
      // A run of part of the tests (a package, file, group or test) keeps the other results
      const partial = Boolean(
        options.packageIds ||
          options.files ||
          options.testIds ||
          options.fileFilter ||
          options.namePattern
      );
      const previous = getState().files;
      inFlight = (async () => {
        try {
          const files = await runTests({
            skipComponentTests: !getState().componentTests,
            // Instrumented code runs several times slower, and a test that builds documents can
            // pass in 2 seconds plain and need 8 with coverage on
            ...(coverageAvailable()
              ? { testTimeout: packageTimeout([INSTRUMENTED_TEST_TIMEOUT, ...getPackages().map(pkg => pkg.testTimeout ?? 0)]) }
              : {}),
            ...options,
            onUpdate: updated =>
              setState({ files: [...mergeResults(previous, updated, partial)] })
          });
          const merged = mergeResults(previous, files, partial);
          // A coverage problem must not lose the results of the run: show it where the coverage goes
          let coverage: CoverageSummary | null = null;
          let coverageError = "";
          try {
            if (coverageAvailable()) await loadCoverageLibs(getPackages().map(pkg => pkg.coverageLibraries));
            coverage = coverageSummary();
            // Failures are logged as they happen; the coverage gets one line when the run is over
            if (coverage) console.info(`Temper | Total coverage: ${totalCoverageLine(coverage)}`);
          } catch (error) {
            coverageError = error instanceof Error ? error.message : String(error);
            console.error("Temper | couldn't work out the coverage:", error);
          }
          setState({ files: merged, coverage, coverageError });
          return summarize(merged);
        } finally {
          inFlight = null;
          setState({ running: false });
        }
      })();
      return inFlight;
    },

    results: () => getState().files,
    coverage: () => getState().coverage,
    coverageError: () => getState().coverageError,
    coverageReport() {
      const summary = getState().coverage;
      return summary ? coverageReport(summary) : null;
    },
    coverageAvailable,
    coverageData,
    coverageSwitchable: () => getState().coverageServer,
    coverageMissing: () => getState().coverageMissing,
    setCoverage: setCoverageEnabled,
    componentTests: () => getState().componentTests,
    setComponentTests(on) {
      setComponentTestsEnabled(on);
      setState({ componentTests: on });
    },
    componentTestFileCount: () =>
      getPackages().reduce((sum, pkg) => sum + Object.keys(pkg.files).filter(isComponentTestFile).length, 0),
    onChange: subscribe,
    packages: () => getPackages().map(pkg => pkg.id),
    refused: getRefused
  };
}
