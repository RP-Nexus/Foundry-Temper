import type { File, Task, Test } from "@vitest/runner";
import { failureText, groupErrorLines, groupFailureText, hasOwnError, skipReason, stripAnsi, testTitle } from "../format";

export type NodeState = "pass" | "fail" | "run" | "skip" | "pending";

/** What to run when a row's run button is clicked (the options `api.run` takes) */
export interface RunTarget {
  packageIds?: string[];
  files?: string[];
  testIds?: string[];
}

/** What the results view needs to draw one row: plain data, nothing live from the runner */
export interface NodeView {
  /** Stable across updates, so Vue can keep each row's element */
  id: string;
  name: string;
  /** A package is the category, then its files, then the groups (describe blocks) and tests */
  kind: "package" | "file" | "suite" | "test";
  state: NodeState;
  error?: string;
  /** For a failed test: its name and every error with diff and stack, as copied by a click */
  errorText?: string;
  /** For a failed test: one single-line entry per error ("path › group › test: message") */
  errorLines?: string[];
  /** For a skipped test: why, when the test said (`ctx.skip(condition, "reason")`) */
  note?: string;
  /** For a skipped test: one single-line entry ("path › group › test: reason") */
  skipLine?: string;
  children?: NodeView[];
  /** What this row's run button runs */
  run: RunTarget;
}

function testState(test: Test): NodeState {
  const state = test.result?.state;
  if (state === "pass") return "pass";
  if (state === "fail") return "fail";
  if (state === "run") return "run";
  if (state === "skip" || state === "todo" || test.mode === "skip" || test.mode === "todo") {
    return "skip";
  }
  // Nothing recorded yet: it is waiting its turn
  return "pending";
}

/** The ids of every test at or under a node, for running a whole group */
function testIdsUnder(node: NodeView): string[] {
  if (node.kind === "test") return [node.id];
  return (node.children ?? []).flatMap(testIdsUnder);
}

/** Each of a failed test's errors squeezed onto one line, led by the test's name */
function errorLinesOf(test: Test): string[] {
  const title = testTitle(test);
  return (test.result?.errors ?? []).map(error => {
    const message = stripAnsi(`${error.name ?? "Error"}: ${error.message}`).replace(/\s*\n\s*/g, " ").trim();
    return `${title}: ${message}`;
  });
}

/** Every skipped test in display order, one per line, with its reason when it gave one */
export function allSkipLines(rows: NodeView[]): string[] {
  return rows.flatMap(row => [
    ...(row.skipLine ? [row.skipLine] : []),
    ...allSkipLines(row.children ?? [])
  ]);
}

/** A skipped test on one line, led by its name: "path › group › test: reason" */
function skipLineOf(test: Test): string {
  const title = testTitle(test);
  const note = skipReason(test);
  return note ? `${title}: ${note}` : `${title}: skipped, no reason given`;
}

/** Every error of every failed test, in display order, one per line, for copying in one go */
export function allErrorLines(rows: NodeView[]): string[] {
  return rows.flatMap(row => [
    ...(row.errorLines ?? []),
    ...allErrorLines(row.children ?? [])
  ]);
}

function nodeOf(task: Task, filepath: string, isFile: boolean): NodeView {
  if (task.type === "test") {
    const state = testState(task as Test);
    return {
      id: task.id,
      name: task.name,
      kind: "test",
      state,
      error: state === "fail" ? stripAnsi(task.result?.errors?.[0]?.message ?? "") : undefined,
      errorText: state === "fail" ? failureText(task as Test) : undefined,
      errorLines: state === "fail" ? errorLinesOf(task as Test) : undefined,
      note: state === "skip" ? skipReason(task as Test) : undefined,
      skipLine: state === "skip" ? skipLineOf(task as Test) : undefined,
      run: { files: [filepath], testIds: [task.id] }
    };
  }
  const children = "tasks" in task ? task.tasks.map(child => nodeOf(child, filepath, false)) : [];
  const node: NodeView = {
    id: task.id,
    // A file is named "<package id>:<path>": the package is shown on its own row
    name: isFile ? filepath.slice(filepath.indexOf(":") + 1) : task.name,
    kind: isFile ? "file" : "suite",
    state: "pending",
    children,
    run: { files: [filepath] }
  };
  if (!isFile) node.run = { files: [filepath], testIds: testIdsUnder(node) };
  // A hook of this group failed (beforeAll, afterAll): that is its own failure, apart from its tests
  if (hasOwnError(task)) {
    node.error = stripAnsi(task.result?.errors?.[0]?.message ?? "");
    node.errorText = groupFailureText(task);
    node.errorLines = groupErrorLines(task);
  }
  return node;
}

/** The runner's live trees as plain rows, grouped under their package */
export function snapshot(files: File[]): NodeView[] {
  const packages = new Map<string, NodeView[]>();
  for (const file of files) {
    const id = file.filepath.slice(0, file.filepath.indexOf(":"));
    const list = packages.get(id) ?? [];
    list.push(nodeOf(file, file.filepath, true));
    packages.set(id, list);
  }
  return [...packages].map(([id, children]) => ({
    id: `package:${id}`,
    name: id,
    kind: "package" as const,
    state: "pending" as const,
    children,
    run: { packageIds: [id] }
  }));
}

/** What re-runs every failed test: the files they are in and their ids */
export function failedTarget(rows: NodeView[]): RunTarget | null {
  const files = new Set<string>();
  const testIds: string[] = [];
  const visit = (node: NodeView, file: string | undefined): void => {
    const here = node.kind === "file" ? node.run.files?.[0] : file;
    if (node.kind === "test") {
      if (node.state === "fail" && here) {
        files.add(here);
        testIds.push(node.id);
      }
      return;
    }
    for (const child of node.children ?? []) visit(child, here);
  };
  for (const row of rows) visit(row, undefined);
  return testIds.length ? { files: [...files], testIds } : null;
}
