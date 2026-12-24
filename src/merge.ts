import type { File, Task, Test } from "@vitest/runner";

function eachTest(task: Task, visit: (test: Test) => void): void {
  if (task.type === "test") visit(task as Test);
  else if ("tasks" in task) for (const child of task.tasks) eachTest(child, visit);
}

/**
 * Puts the earlier result back on the tests a partial run left out. The runner marks those tests
 * skipped; they were not skipped, they just weren't part of this run. A test with no earlier result
 * goes back to "not run yet".
 */
function restoreDeselected(file: File, earlier: File | undefined): void {
  const before = new Map<string, Test>();
  if (earlier) eachTest(earlier, test => before.set(test.id, test));
  eachTest(file, test => {
    if (!(test.meta as Record<string, unknown> | undefined)?.temperDeselected) return;
    const old = before.get(test.id);
    if (old) {
      test.result = old.result;
      test.mode = old.mode;
    } else {
      test.result = undefined;
      test.mode = "run";
    }
  });
}

/**
 * The results to show after a run. A full run replaces everything. A partial run (a package, file,
 * group or test) replaces only what it ran and keeps the rest of the earlier results where they were.
 */
export function mergeResults(
  previous: File[] | null,
  current: File[],
  partial: boolean
): File[] {
  const earlierByPath = new Map((previous ?? []).map(file => [file.filepath, file]));
  for (const file of current) restoreDeselected(file, earlierByPath.get(file.filepath));
  if (!partial || !previous) return current;

  const currentByPath = new Map(current.map(file => [file.filepath, file]));
  const merged = previous.map(file => currentByPath.get(file.filepath) ?? file);
  for (const file of current) {
    if (!earlierByPath.has(file.filepath)) merged.push(file);
  }
  return merged;
}
