import {
  GLOBAL_EXPECT,
  JestAsymmetricMatchers,
  JestChaiExpect,
  JestExtend,
  chai,
  setState
} from "@vitest/expect";
import type { ExpectStatic } from "@vitest/expect";

let installed = false;

/** Vitest's `expect` (the same matchers as `vitest`), built straight from @vitest/expect. */
export function getExpect(): ExpectStatic {
  if (!installed) {
    chai.use(JestExtend);
    chai.use(JestChaiExpect);
    chai.use(JestAsymmetricMatchers);
    // Never shorten a value in a failure message ("{ att: 10, ... (7) }"): 0 turns truncation off
    chai.config.truncateThreshold = 0;
    Object.defineProperty(globalThis, GLOBAL_EXPECT, {
      value: chai.expect,
      configurable: true,
      writable: true
    });
    installed = true;
  }
  return chai.expect as unknown as ExpectStatic;
}

export function setCurrentTestName(name: string): void {
  setState({ currentTestName: name }, getExpect());
}
