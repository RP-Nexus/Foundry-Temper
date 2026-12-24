/**
 * The version of the API other packages register tests against (semver).
 *
 * This number only changes when ALL of these are true:
 *  1. a version of the API has already been released (until then it stays at 1.0.0 however much
 *     the API changes), and
 *  2. the change breaks what that released version did, and
 *  3. it can't be done in a backward-compatible way.
 * Additions, fixes and anything a released package keeps working through do not change it. When it
 * does change, bump the major version and add a section to CHANGELOG.md.
 *
 * A package that registers with another major version is refused with a clear message instead of
 * failing in a confusing way.
 */
export const API_VERSION = "1.0.0";

interface Parsed {
  major: number;
  minor: number;
  patch: number;
}

export function parseVersion(version: string): Parsed | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3])
  };
}

export type Compatibility =
  | { ok: true }
  | { ok: false; reason: string };

/** Can a package written against `wanted` use the API `installed`? */
export function checkCompatibility(
  wanted: string,
  installed: string = API_VERSION
): Compatibility {
  const want = parseVersion(wanted);
  if (!want)
    return { ok: false, reason: `"${wanted}" is not a version like 1.0.0` };
  const have = parseVersion(installed);
  if (!have) return { ok: false, reason: `installed version is invalid` };
  if (want.major !== have.major)
    return {
      ok: false,
      reason: `needs API ${wanted} but Temper provides ${installed} (different major version)`
    };
  if (want.minor > have.minor)
    return {
      ok: false,
      reason: `needs API ${wanted} but Temper provides ${installed}: update Temper`
    };
  return { ok: true };
}
