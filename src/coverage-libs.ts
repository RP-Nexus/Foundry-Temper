import type libCoverageModule from "istanbul-lib-coverage";
import type * as traceMappingModule from "@jridgewell/trace-mapping";

/**
 * The two libraries coverage reads the counters with. Temper doesn't carry them: the package that
 * registers its tests provides them (its `coverageLibraries` loader), the way it installs
 * istanbul-lib-instrument for the dev server. They are types only here.
 */
export interface CoverageLibs {
  /** `istanbul-lib-coverage` */
  libCoverage: typeof libCoverageModule;
  /** `@jridgewell/trace-mapping` */
  traceMapping: typeof traceMappingModule;
}

let provided: CoverageLibs | null = null;

/** Hands Temper the libraries (a package's loader result, or a test) */
export function provideCoverageLibs(libs: CoverageLibs): void {
  provided = libs;
}

export const coverageLibsReady = (): boolean => provided !== null;

/** The libraries, or an error saying what to do when no package provided them */
export function coverageLibs(): CoverageLibs {
  if (!provided) {
    throw new Error(
      "Coverage needs istanbul-lib-coverage and @jridgewell/trace-mapping, which the package that registers its tests provides (a `coverageLibraries` loader in register()). None did."
    );
  }
  return provided;
}

/** Asks the registered packages for the libraries, once; the first that has a loader wins */
export async function loadCoverageLibs(
  loaders: Array<(() => Promise<CoverageLibs>) | undefined>
): Promise<void> {
  if (provided) return;
  for (const load of loaders) {
    if (!load) continue;
    provided = await load();
    return;
  }
}
