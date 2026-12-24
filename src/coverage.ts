import { coverageLibs } from "./coverage-libs";

/**
 * Coverage of the code the tests ran. It only exists when the system's code was instrumented while
 * served (the Run with coverage button asks the package to serve it that way): the instrumented code keeps a counter for every
 * statement, branch and function in `globalThis.__coverage__`.
 */
export interface CoverageMetric {
  covered: number;
  total: number;
  /** null when there is nothing of that kind to cover */
  pct: number | null;
}

export interface CoverageFigures {
  lines: CoverageMetric;
  statements: CoverageMetric;
  functions: CoverageMetric;
  branches: CoverageMetric;
}

export interface CoverageSummary {
  total: CoverageFigures;
  /** `file` is shown ("src/module/x.ts"); `path` is the full name the counters are kept under */
  files: (CoverageFigures & { file: string; path: string })[];
}

/** How a file's lines ran: line number -> times run, and the lines where only some branches ran */
export interface LineCoverage {
  hits: Record<number, number>;
  partial: number[];
}

interface Position {
  line: number;
  column: number;
}
interface Span {
  start: Position;
  end: Position;
}
interface RawFile {
  path: string;
  statementMap: Record<string, Span>;
  fnMap: Record<string, { name: string; decl: Span; loc: Span; line?: number }>;
  branchMap: Record<string, { type: string; loc: Span; locations: Span[]; line?: number }>;
  s: Record<string, number>;
  f: Record<string, number>;
  b: Record<string, number[]>;
  /** The map from the code that ran back to the source, as the instrumenter was given it */
  inputSourceMap?: object;
}
type RawCoverage = Record<string, RawFile>;

function raw(): RawCoverage | null {
  const found = (globalThis as { __coverage__?: RawCoverage }).__coverage__;
  return found && typeof found === "object" && Object.keys(found).length > 0 ? found : null;
}

/** Was the code instrumented? */
export function coverageAvailable(): boolean {
  return raw() !== null;
}

/** Sets every counter back to zero, so what is counted from now on is only what runs next */
export function resetCoverage(): void {
  const data = raw();
  if (!data) return;
  for (const file of Object.values(data)) {
    for (const key of Object.keys(file.s)) file.s[key] = 0;
    for (const key of Object.keys(file.f)) file.f[key] = 0;
    for (const key of Object.keys(file.b)) file.b[key] = file.b[key]!.map(() => 0);
  }
}

type Maps = Pick<RawFile, "statementMap" | "fnMap" | "branchMap">;

/** Where things are in the source each file came from; they never change, so they are worked out once */
const originalMaps = new Map<string, Maps>();

/**
 * The instrumented code is the TypeScript after it was turned into JavaScript, so the positions
 * istanbul recorded are positions in that JavaScript. The map it kept says where each one is in the
 * original file: this is the file's maps with every position moved there. A statement or function
 * that can't be placed is left out; a branch keeps its slot (the counters line up by index) at line 0.
 */
function originalPositions(file: RawFile): Maps {
  const cached = originalMaps.get(file.path);
  if (cached) return cached;
  const { TraceMap, originalPositionFor, LEAST_UPPER_BOUND } = coverageLibs().traceMapping;
  const trace = file.inputSourceMap ? new TraceMap(file.inputSourceMap as never) : null;
  const move = (at: Position | undefined): Position | null => {
    // An implicit else branch is recorded with no position at all
    if (!at || typeof at.line !== "number" || typeof at.column !== "number") return null;
    if (!trace) return at;
    const found = originalPositionFor(trace, { line: at.line, column: at.column });
    if (found.line !== null) return { line: found.line, column: found.column };
    const next = originalPositionFor(trace, { line: at.line, column: at.column, bias: LEAST_UPPER_BOUND });
    return next.line !== null ? { line: next.line, column: next.column } : null;
  };
  const span = (from: Span | undefined): Span | null => {
    if (!from) return null;
    const start = move(from.start);
    if (!start) return null;
    // An end that can't be placed is taken to be the start's line: only whole lines are reported
    return { start, end: (from.end && move(from.end)) || start };
  };
  const moved: Maps = { statementMap: {}, fnMap: {}, branchMap: {} };
  for (const [key, from] of Object.entries(file.statementMap)) {
    const to = span(from);
    if (to) moved.statementMap[key] = to;
  }
  for (const [key, from] of Object.entries(file.fnMap)) {
    const decl = span(from.decl);
    const loc = span(from.loc);
    if (decl && loc) moved.fnMap[key] = { ...from, decl, loc, line: loc.start.line };
  }
  const nowhere: Span = { start: { line: 0, column: 0 }, end: { line: 0, column: 0 } };
  for (const [key, from] of Object.entries(file.branchMap)) {
    const loc = span(from.loc) ?? nowhere;
    moved.branchMap[key] = {
      ...from,
      loc,
      locations: (from.locations ?? []).map(each => span(each) ?? nowhere),
      line: loc.start.line
    };
  }
  originalMaps.set(file.path, moved);
  return moved;
}

/** One file's coverage as the counters stand now, positioned in its original source */
function fileData(file: RawFile): object {
  const maps = originalPositions(file);
  const keep = (counts: Record<string, number>, kept: object): Record<string, number> =>
    Object.fromEntries(Object.entries(counts).filter(([key]) => key in kept));
  return {
    path: file.path,
    ...maps,
    s: keep(file.s, maps.statementMap),
    f: keep(file.f, maps.fnMap),
    b: JSON.parse(JSON.stringify(file.b))
  };
}

/** The whole coverage data as plain JSON, to save and make a report from */
export function coverageData(): object | null {
  const data = raw();
  return data ? JSON.parse(JSON.stringify(data)) : null;
}

function figures(summary: {
  toJSON(): Record<string, { covered: number; total: number; pct: number | string }>;
}): CoverageFigures {
  const json = summary.toJSON();
  const metric = (key: string): CoverageMetric => {
    const m = json[key]!;
    return { covered: m.covered, total: m.total, pct: typeof m.pct === "number" ? m.pct : null };
  };
  return {
    lines: metric("lines"),
    statements: metric("statements"),
    functions: metric("functions"),
    branches: metric("branches")
  };
}

/** Where the code ran, in total and file by file; null when the code wasn't instrumented */
export function coverageSummary(): CoverageSummary | null {
  const data = raw();
  if (!data) return null;
  const map = coverageLibs().libCoverage.createCoverageMap(
    Object.fromEntries(Object.entries(data).map(([path, file]) => [path, fileData(file)])) as never
  );
  return {
    total: figures(map.getCoverageSummary() as never),
    files: map.files().map(file => ({
      path: file,
      // "G:/.../systems/rifts/src/module/x.ts" -> "src/module/x.ts"
      file: file.replace(/\\/g, "/").replace(/^.*?\/(src\/)/i, "$1"),
      ...figures(map.fileCoverageFor(file).toSummary() as never)
    }))
  };
}

/** Functions of one file that never ran, from the counters held right now; null when the file isn't known */
export function missedFunctions(path: string): { name: string; line: number }[] | null {
  const entry = raw()?.[path];
  if (!entry) return null;
  const maps = originalPositions(entry);
  return Object.entries(maps.fnMap)
    .filter(([key]) => (entry.f[key] ?? 0) === 0)
    .map(([, fn]) => ({ name: fn.name, line: fn.loc.start.line }))
    .sort((a, b) => a.line - b.line);
}

/** Which lines of one file ran, from the counters held right now; null when the file isn't known */
export function lineCoverage(path: string): LineCoverage | null {
  const data = raw();
  const entry = data?.[path];
  if (!entry) return null;
  const file = coverageLibs().libCoverage.createFileCoverage(fileData(entry) as never);
  const hits = file.getLineCoverage() as Record<number, number>;
  const byLine = file.getBranchCoverageByLine() as Record<number, { covered: number; total: number }>;
  const partial = Object.entries(byLine)
    .filter(([line, b]) => (hits[Number(line)] ?? 0) > 0 && b.covered < b.total)
    .map(([line]) => Number(line));
  return { hits, partial };
}
