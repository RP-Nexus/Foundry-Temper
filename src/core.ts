import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  it,
  startTests,
  test
} from "@vitest/runner";
import type {
  File,
  Task,
  Test,
  VitestRunner,
  VitestRunnerConfig
} from "@vitest/runner";
import { getExpect, setCurrentTestName } from "./expect";
import { failureText, groupFailureText, groupTitle, hasOwnError, skipReason } from "./format";
import { isComponentTestFile } from "./features";
import { getPackages } from "./registry";

export { registerPackage, getPackages, getRefused } from "./registry";
export { API_VERSION, checkCompatibility } from "./version";
export { mergeResults } from "./merge";
export {
  coverageAvailable,
  coverageData,
  coverageSummary,
  lineCoverage,
  missedFunctions,
  resetCoverage
} from "./coverage";
export { coverageReport, ranges } from "./coverage-report";
export { provideCoverageLibs } from "./coverage-libs";
export type { CoverageLibs } from "./coverage-libs";
export { COMPONENT_MARK, isComponentTestFile } from "./features";
export type { TestPackage } from "./registry";
export type { File, Task, Test } from "@vitest/runner";

export interface RunOptions {
  /** Only run packages with these ids (default: all). */
  packageIds?: string[];
  /** Only run files whose path contains this text. */
  fileFilter?: string;
  /** Only run these files, named as the results name them ("<package id>:<path>") */
  files?: string[];
  /** Only run these tests (by their id in the results); the rest of their files are left out */
  testIds?: string[];
  /** Only run tests whose full name matches. */
  namePattern?: RegExp;
  /** Leave out the component test files (see features.ts), so they aren't even loaded. */
  skipComponentTests?: boolean;
  /** Called after every test and suite finishes, with the live file trees. */
  onUpdate?: (files: File[]) => void;
  testTimeout?: number;
  /** @internal The `testTimeout` of each package in this run, so the longest sets the default. */
  packageTimeouts?: number[];
}

export interface Summary {
  total: number;
  passed: number;
  failed: number;
  /** Skipped on purpose (it.skip, it.todo): never a test that just hasn't run yet */
  skipped: number;
  /** Not finished: waiting to run or running now. Always 0 once a run is over. */
  pending: number;
  failures: { name: string; message: string }[];
  /** Every skipped test with the reason it gave (`ctx.skip(condition, "reason")`), when it gave one */
  skips: { name: string; reason?: string }[];
}

const CONFIG: VitestRunnerConfig = {
  root: "/",
  setupFiles: [],
  name: undefined,
  passWithNoTests: true,
  testNamePattern: undefined,
  allowOnly: true,
  sequence: {
    shuffle: false,
    concurrent: false,
    seed: 0,
    hooks: "stack",
    setupFiles: "parallel"
  },
  chaiConfig: undefined,
  maxConcurrency: 5,
  testTimeout: 5000,
  hookTimeout: 10000,
  retry: 0,
  includeTaskLocation: false,
  tags: [],
  tagsFilter: undefined,
  strictTags: false
};

/** What a test file can use without importing: the same names vitest has as globals. */
function globalsFor(): Record<string, unknown> {
  return {
    describe,
    it,
    test,
    beforeAll,
    afterAll,
    beforeEach,
    afterEach,
    expect: getExpect()
  };
}

const isActive = (task: Task): boolean => task.mode !== "skip" && task.mode !== "todo";

/**
 * Leaves out of this run every test that would have run but isn't one of the chosen ones. They are
 * marked, so the results can tell "left out of this run" from "skipped on purpose" and keep their
 * earlier results. A group with nothing left to run is skipped whole, so its hooks don't run.
 * Returns whether anything under the task still runs.
 */
function leaveOut(task: Task, selected: Set<string>): boolean {
  if (task.type === "test") {
    if (isActive(task) && !selected.has(task.id)) {
      task.mode = "skip";
      (task.meta as Record<string, unknown>).temperDeselected = true;
    }
    return isActive(task);
  }
  let anyRuns = false;
  if ("tasks" in task) {
    for (const child of task.tasks) anyRuns = leaveOut(child, selected) || anyRuns;
  }
  if (!anyRuns && isActive(task)) task.mode = "skip";
  return anyRuns;
}

/** The longest `testTimeout` a package in the run asked for, or the default of 5 seconds. */
export function packageTimeout(timeouts: number[] = []): number {
  return Math.max(CONFIG.testTimeout, ...timeouts);
}

class FoundryRunner implements VitestRunner {
  config: VitestRunnerConfig;
  private loaders: Record<string, () => Promise<unknown>>;
  private files: File[] = [];
  private onUpdate: ((files: File[]) => void) | undefined;
  private selected: Set<string> | null;

  constructor(
    loaders: Record<string, () => Promise<unknown>>,
    options: RunOptions
  ) {
    this.loaders = loaders;
    this.onUpdate = options.onUpdate;
    this.selected = options.testIds ? new Set(options.testIds) : null;
    const testTimeout = options.testTimeout ?? packageTimeout(options.packageTimeouts);
    this.config = {
      ...CONFIG,
      testNamePattern: options.namePattern,
      testTimeout,
      // A hook that builds what the tests need (a character, its items) is as slow as a test: never
      // give it less time than a test gets
      hookTimeout: Math.max(CONFIG.hookTimeout, testTimeout)
    };
  }

  async importFile(filepath: string): Promise<void> {
    const load = this.loaders[filepath];
    if (!load) throw new Error(`No test file registered as ${filepath}`);
    await load();
  }

  onCollected(files: File[]): void {
    this.files = files;
    if (this.selected) for (const file of files) leaveOut(file, this.selected);
    this.onUpdate?.(files);
  }

  onBeforeTryTask(test: Test): void {
    setCurrentTestName(test.fullName ?? test.name);
  }

  onAfterRunTask(test: Test): void {
    // Failures go to the console as they happen, in full, so they can be read and copied there
    if (test.result?.state === "fail") console.error(`Temper | ✘ ${failureText(test)}`);
    this.onUpdate?.(this.files);
  }

  onAfterRunSuite(suite: Task): void {
    // A hook that failed (beforeAll, afterAll) is logged like a failed test
    if (hasOwnError(suite)) console.error(`Temper | ✘ ${groupFailureText(suite)}`);
    this.onUpdate?.(this.files);
  }
}

/** Runs the registered tests in this realm (Foundry's page, or Node for the smoke test). */
export async function runTests(options: RunOptions = {}): Promise<File[]> {
  const loaders: Record<string, () => Promise<unknown>> = {};
  const packageTimeouts: number[] = [];
  for (const pkg of getPackages()) {
    if (options.packageIds && !options.packageIds.includes(pkg.id)) continue;
    for (const [path, load] of Object.entries(pkg.files)) {
      const key = `${pkg.id}:${path}`;
      if (options.fileFilter && !path.includes(options.fileFilter)) continue;
      if (options.skipComponentTests && isComponentTestFile(path)) continue;
      if (options.files && !options.files.includes(key)) continue;
      loaders[key] = load;
      if (pkg.testTimeout) packageTimeouts.push(pkg.testTimeout);
    }
  }

  const runner = new FoundryRunner(loaders, { ...options, packageTimeouts });
  const globals = globalsFor();
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries(globals)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true
    });
  }
  try {
    return await startTests(Object.keys(loaders), runner);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  }
}

function walk(task: Task, visit: (test: Test) => void): void {
  if (task.type === "test") visit(task as Test);
  else if ("tasks" in task) for (const child of task.tasks) walk(child, visit);
}

/** Calls back for every group (and the file) that has an error of its own */
function walkGroups(task: Task, visit: (group: Task) => void): void {
  if (task.type === "test") return;
  if (hasOwnError(task)) visit(task);
  if ("tasks" in task) for (const child of task.tasks) walkGroups(child, visit);
}

export function summarize(files: File[]): Summary {
  const summary: Summary = {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
    failures: [],
    skips: []
  };
  for (const file of files) {
    let inFile = 0;
    walk(file, test => {
      inFile++;
      summary.total++;
      const state = test.result?.state;
      if (state === "pass") summary.passed++;
      else if (state === "fail") {
        summary.failed++;
        summary.failures.push({
          name: test.fullName ?? test.name,
          message: test.result?.errors?.[0]?.message ?? "failed"
        });
      } else if (state === "skip" || state === "todo" || test.mode === "skip" || test.mode === "todo") {
        summary.skipped++;
        summary.skips.push({ name: test.fullName ?? test.name, reason: skipReason(test) });
      } else {
        // No result yet, or still running
        summary.pending++;
      }
    });
    // A group whose own hook failed: its tests are skipped (beforeAll) or passed (afterAll), so the
    // failure would otherwise be nowhere in the totals
    if (inFile > 0) {
      walkGroups(file, group => {
        summary.total++;
        summary.failed++;
        summary.failures.push({
          name: groupTitle(group),
          message: group.result?.errors?.[0]?.message ?? "a hook failed"
        });
      });
    }
    // A file that registered nothing is a mistake (e.g. a cached module that didn't run again)
    if (inFile === 0) {
      summary.total++;
      summary.failed++;
      summary.failures.push({
        name: file.name,
        message:
          file.result?.errors?.[0]?.message ??
          "No tests were registered by this file. If it already ran once, its loader must return a freshly evaluated module each run."
      });
    }
  }
  return summary;
}
