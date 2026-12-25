import type { CoverageLibs } from "./coverage-libs";
import { checkCompatibility } from "./version";

/** A package (system or module) that has tests: file path -> lazy loader of that test file. */
export interface TestPackage {
  id: string;
  label?: string;
  /** The Temper API version this package was written against, e.g. "1.0.0". */
  apiVersion: string;
  files: Record<string, () => Promise<unknown>>;
  /**
   * How long one of this package's tests may take, in milliseconds, when the run doesn't ask for
   * its own `testTimeout`. Default 5000. A package whose tests build documents can need more; a
   * run that includes several packages uses the longest of them.
   */
  testTimeout?: number;
  /**
   * Gives Temper the libraries coverage needs (`istanbul-lib-coverage` as `libCoverage` and
   * `@jridgewell/trace-mapping` as `traceMapping`), so the package installs them and Temper carries
   * none. Only asked for when a run finds coverage on. Leave it out when you don't use coverage.
   */
  coverageLibraries?: () => Promise<CoverageLibs>;
}

const packages = new Map<string, TestPackage>();
const refused = new Map<string, string>();

/**
 * Registering the same id again replaces the old entry (this is what hot reload does).
 * Returns an error message when the package was refused, otherwise null.
 */
export function registerPackage(pkg: TestPackage): string | null {
  const compatibility = checkCompatibility(pkg.apiVersion);
  if (!compatibility.ok) {
    const message = `${pkg.id} ${compatibility.reason}`;
    packages.delete(pkg.id);
    refused.set(pkg.id, message);
    return message;
  }
  refused.delete(pkg.id);
  packages.set(pkg.id, pkg);
  return null;
}

export function getPackages(): TestPackage[] {
  return [...packages.values()];
}

/** Packages that registered with an API version this copy can't serve, and why. */
export function getRefused(): { id: string; reason: string }[] {
  return [...refused].map(([id, reason]) => ({ id, reason }));
}
