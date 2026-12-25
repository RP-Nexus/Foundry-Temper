import type { Task, Test } from "@vitest/runner";

type TestError = NonNullable<NonNullable<Test["result"]>["errors"]>[number];

// Colour codes (ESC [ ... m, and the other ESC [ sequences) from the diff output; the page can't show
// them. Also the same codes once JSON has written the escape character out as the text \u001b.
const ANSI = /(?:\u001b|\\u001b)\[[0-9;?]*[A-Za-z]/gi;

/** The text without terminal colour codes */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, "");
}

/**
 * Why a test was skipped, when it said (`ctx.skip(condition, "reason")`). The runner stores the
 * reason on the result as `note`, but its types don't declare it.
 */
export function skipReason(test: Test): string | undefined {
  const note = (test.result as { note?: string } | undefined)?.note?.trim();
  if (note) return note;
  // A group whose beforeAll failed has all its tests skipped by the runner, with no note of their own
  const failed = failedGroupOf(test);
  return failed ? `a hook of "${failed.name}" failed: ${oneLine(failed.result?.errors?.[0]?.message ?? "")}` : undefined;
}

const oneLine = (text: string): string => stripAnsi(text).replace(/\s*\n\s*/g, " ").trim();

/** Has this group (or file) an error of its own, from a hook (beforeAll, afterAll)? A failed test doesn't put one here. */
export function hasOwnError(group: Task): boolean {
  return (group.result?.errors?.length ?? 0) > 0;
}

/** The nearest group or file around a task that has an error of its own */
function failedGroupOf(task: Task): Task | undefined {
  let parent: Task | undefined = task.suite ?? task.file;
  while (parent) {
    if (hasOwnError(parent)) return parent;
    parent = parent.suite ?? (parent.file !== parent ? parent.file : undefined);
  }
  return undefined;
}

/** "path › group": names a group or file for a log line or a copied error */
export function groupTitle(group: Task): string {
  const names: string[] = [];
  let parent: Task | undefined = group.type === "suite" ? group : undefined;
  while (parent && parent.type === "suite" && parent.name) {
    names.unshift(parent.name);
    parent = parent.suite;
  }
  const file = group.file?.filepath ?? "";
  return file ? [file, ...names].join(" › ") : names.join(" › ");
}

/** A group's own errors as text: its name, then each error with everything */
export function groupFailureText(group: Task): string {
  const errors = group.result?.errors ?? [];
  return `${groupTitle(group)}\n\n${errors.map(formatError).join("\n\n")}`;
}

/** A group's own errors, each on one line, led by the group's name */
export function groupErrorLines(group: Task): string[] {
  const title = groupTitle(group);
  return (group.result?.errors ?? []).map(error => `${title}: ${oneLine(`${error.name ?? "Error"}: ${error.message}`)}`);
}

/** "path › group › test": names a test for a log line or a copied error */
export function testTitle(test: Test): string {
  const names = [test.name];
  let parent: Task | undefined = test.suite;
  while (parent && parent.type === "suite" && parent.name) {
    names.unshift(parent.name);
    parent = parent.suite;
  }
  const file = test.file?.filepath ?? "";
  return file ? `${file} › ${names.join(" › ")}` : names.join(" › ");
}

/** The whole error object as JSON: every field, nothing left out (circular references are marked) */
function fullObject(error: TestError): string {
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(
      error,
      (_key, value) => {
        if (typeof value === "object" && value !== null) {
          if (seen.has(value)) return "[Circular]";
          seen.add(value);
        }
        // Clean each string before it is written out: JSON would turn the escape character into
        // the text \u001b, which the cleanup of the finished text would no longer recognise
        if (typeof value === "string") return stripAnsi(value);
        return typeof value === "bigint" ? `${value}n` : value;
      },
      2
    );
  } catch (failure) {
    return `(the error object could not be written out: ${String(failure)})`;
  }
}

/** One error with everything: its name and message, the diff, the stack, then the full object */
export function formatError(error: TestError): string {
  const parts = [`${error.name ?? "Error"}: ${error.message}`];
  if (error.diff) parts.push(String(error.diff));
  if (error.stack) parts.push(String(error.stack));
  parts.push(`Full error object:\n${fullObject(error)}`);
  return stripAnsi(parts.join("\n\n"));
}

/** The whole failure of a test as text: its name, then each of its errors */
export function failureText(test: Test): string {
  const errors = test.result?.errors ?? [];
  return `${testTitle(test)}\n\n${errors.map(formatError).join("\n\n")}`;
}
