/**
 * Optional parts of Temper that a person can switch off. Component tests are the first: test files
 * for Vue components (they mount a component and click on it), kept apart because they need
 * `@vue/test-utils`, which the package under test installs itself. Temper doesn't depend on it.
 */

/** A test file is a component test when its name has ".component." in it (a.component.foundry.test.ts) */
export const COMPONENT_MARK = ".component.";

export const isComponentTestFile = (path: string): boolean => path.includes(COMPONENT_MARK);

const COMPONENT_KEY = "temper.componentTests";

/** Is the switch for component tests on? On unless it was switched off (kept in this browser). */
export function componentTestsEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(COMPONENT_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setComponentTestsEnabled(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(COMPONENT_KEY, on ? "on" : "off");
  } catch {
    // storage refused (private window): the switch can't be remembered
  }
}
