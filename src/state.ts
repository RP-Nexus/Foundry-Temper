import type { File } from "@vitest/runner";
import type { CoverageSummary } from "./coverage";

export interface RunState {
  running: boolean;
  files: File[] | null;
  /** Coverage of the last run, when the code was instrumented */
  coverage: CoverageSummary | null;
  /** Is Foundry served by a dev server that can instrument code (Temper's Vite plugin)? */
  coverageServer: boolean;
  /** Why the coverage of the last run couldn't be worked out, or empty */
  coverageError: string;
}

let state: RunState = { running: false, files: null, coverage: null, coverageServer: false, coverageError: "" };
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
