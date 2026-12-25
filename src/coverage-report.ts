import { lineCoverage, missedFunctions } from "./coverage";
import type { CoverageMetric, CoverageSummary } from "./coverage";

const pct = (metric: CoverageMetric): string =>
  metric.pct === null ? "-" : `${metric.pct.toFixed(1)}%`;

/** The one number for how much of the code the tests run: the share of all counted lines that ran ("21.1%") */
export function totalCoverage(summary: CoverageSummary): string {
  return pct(summary.total.lines);
}

/** The total first, then how the other measures stand: "21.1% (statements 20.4% · branches 14.2% · functions 24.4%)" */
export function totalCoverageLine(summary: CoverageSummary): string {
  const { total } = summary;
  return `${totalCoverage(summary)} (statements ${pct(total.statements)} · branches ${pct(total.branches)} · functions ${pct(total.functions)})`;
}

/** [3, 4, 5, 9] -> "3-5, 9" */
export function ranges(lines: number[]): string {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let end = i;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end]! + 1) end++;
    parts.push(end === i ? String(sorted[i]) : `${sorted[i]}-${sorted[end]}`);
    i = end + 1;
  }
  return parts.join(", ");
}

/**
 * The gaps in the coverage as plain text (Markdown) that a person or a tool can read to decide what
 * to test next: for every file that isn't fully covered, which lines never ran, which ran only
 * partly, and which functions were never called. Files with the most lines not run come first.
 */
export function coverageReport(summary: CoverageSummary): string {
  const rows = summary.files
    .map(file => {
      const lines = lineCoverage(file.path);
      const hits = lines?.hits ?? {};
      const missed = Object.keys(hits).map(Number).filter(line => line > 0 && hits[line] === 0);
      return {
        file,
        missed,
        partial: lines?.partial ?? [],
        functions: missedFunctions(file.path) ?? []
      };
    })
    .filter(row => row.missed.length || row.partial.length || row.functions.length)
    .sort((a, b) => b.missed.length - a.missed.length || a.file.file.localeCompare(b.file.file));

  const out: string[] = [
    "# Coverage report (Temper)",
    "",
    `Total coverage: ${totalCoverageLine(summary)}`,
    `${summary.total.lines.covered} of ${summary.total.lines.total} lines ran.`,
    `${summary.files.length} files counted, ${summary.files.length - rows.length} fully covered, ${rows.length} with gaps below (most lines not run first).`,
    "",
    "missed = lines that never ran. partial = lines that ran but a branch (an if/else side, a ?:, a &&) did not. functions = never called. Line numbers are in the original TypeScript.",
    ""
  ];
  for (const row of rows) {
    out.push(
      `## ${row.file.file} — lines ${pct(row.file.lines)}, ${row.missed.length} not run`
    );
    if (row.missed.length) out.push(`missed: ${ranges(row.missed)}`);
    if (row.partial.length) out.push(`partial: ${ranges(row.partial)}`);
    if (row.functions.length) {
      out.push(`functions: ${row.functions.map(fn => `${fn.name} (line ${fn.line})`).join(", ")}`);
    }
    out.push("");
  }
  return out.join("\n");
}
