import { checkCompatibility } from "./version";

/** A package (system or module) that has tests: file path -> lazy loader of that test file. */
export interface TestPackage {
  id: string;
  label?: string;
  /** The Temper API version this package was written against, e.g. "1.0.0". */
  apiVersion: string;
  files: Record<string, () => Promise<unknown>>;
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
