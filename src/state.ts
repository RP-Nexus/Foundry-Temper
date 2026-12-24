import type { File } from "@vitest/runner";
import type { CoverageSummary } from "./coverage";
import { componentTestsEnabled } from "./features";

export interface RunState {
  running: boolean;
  files: File[] | null;
  /** Coverage of the last run, when the code was instrumented */
  coverage: CoverageSummary | null;
  /** Is Foundry served by a dev server that can instrument code (Temper's Vite plugin)? */
  coverageServer: boolean;
  /** What the package must install for coverage to work (from the dev server), or empty */
  coverageMissing: string;
  /** Why the coverage of the last run couldn't be worked out, or empty */
  coverageError: string;
  /** Are the component test files (those with ".component." in the name) switched on? */
  componentTests: boolean;
}

let state: RunState = { running: false, files: null, coverage: null, coverageServer: false, coverageMissing: "", coverageError: "", componentTests: componentTestsEnabled() };
const listeners = new Set<() => void>();

export function getState(): RunState {
  return state;
}

export function setState(patch: Partial<RunState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
