import { shallowRef } from "vue";
import { summarize } from "../core";
import type { CoverageSummary } from "../coverage";
import type { Summary } from "../core";
import type { TemperApi } from "../api";
import { snapshot } from "./snapshot";
import type { NodeView } from "./snapshot";

/**
 * What the results view shows. Shallow refs: each update replaces the whole value, and Vue works
 * out which rows changed by comparing the new rows with the old ones.
 */
export const tree = shallowRef<NodeView[]>([]);
export const summary = shallowRef<Summary | null>(null);
export const meta = shallowRef<{
  version: string;
  packages: string[];
  refused: { id: string; reason: string }[];
  /** Was the system's code instrumented, so there is coverage to show? */
  coverageAvailable: boolean;
  /** Can a package turn coverage on from here? */
  coverageSwitchable: boolean;
  /** What the package must install for coverage, or empty */
  coverageMissing: string;
  /** Are the component test files switched on? */
  componentTests: boolean;
  /** How many registered test files are component tests */
  componentTestFiles: number;
}>({
  version: "",
  packages: [],
  refused: [],
  coverageAvailable: false,
  coverageSwitchable: false,
  coverageMissing: "",
  componentTests: true,
  componentTestFiles: 0
});
export const coverage = shallowRef<CoverageSummary | null>(null);
export const coverageError = shallowRef("");

/** Reads the API's current results into the refs the view draws from */
export function refreshView(api: TemperApi): void {
  const files = api.results();
  tree.value = files ? snapshot(files) : [];
  summary.value = files ? summarize(files) : null;
  meta.value = {
    version: api.version,
    packages: api.packages(),
    refused: api.refused(),
    coverageAvailable: api.coverageAvailable(),
    coverageSwitchable: api.coverageSwitchable(),
    coverageMissing: api.coverageMissing(),
    componentTests: api.componentTests(),
    componentTestFiles: api.componentTestFileCount()
  };
  coverage.value = api.coverage();
  coverageError.value = api.coverageError();
}
