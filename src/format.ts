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
  return note || undefined;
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
