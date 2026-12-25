// Plain-Node check of the runner core (no Foundry): npm run build && node test/smoke.mjs
import assert from "node:assert/strict";
import libCoverage from "istanbul-lib-coverage";
import * as traceMapping from "@jridgewell/trace-mapping";
import {
  API_VERSION,
  checkCompatibility,
  coverageAvailable,
  coverageData,
  coverageReport,
  isComponentTestFile,
  coverageSummary,
  lineCoverage,
  missedFunctions,
  ranges,
  mergeResults,
  packageTimeout,
  registerPackage,
  provideCoverageLibs,
  resetCoverage,
  runTests,
  summarize
} from "../dist/core.js";

// version checks
assert.equal(checkCompatibility(API_VERSION).ok, true);
assert.equal(checkCompatibility("2.0.0").ok, false);
assert.equal(checkCompatibility("1.99.0").ok, false);
assert.equal(checkCompatibility("nope").ok, false);
const [maj, min, pat] = API_VERSION.split(".").map(Number);
assert.equal(checkCompatibility(`${maj}.${min}.${pat + 5}`).ok, true, "older patch/minor is fine");

// refused registration
const refused = registerPackage({ id: "too-new", apiVersion: "9.0.0", files: {} });
assert.match(refused, /different major/);

// a package with passing, failing, skipped, async and hooked tests
let hookRuns = 0;
registerPackage({
  id: "demo",
  apiVersion: API_VERSION,
  files: {
    "a.foundry.test.ts": async () => {
      describe("math", () => {
        beforeAll(() => { hookRuns++; });
        it("adds", () => expect(1 + 1).toBe(2));
        it("deep equals", () => expect({ a: [1, 2] }).toEqual({ a: [1, 2] }));
        it("fails with a message", () => expect(1 + 1).toBe(3));
        it("async", async () => {
          await new Promise(r => setTimeout(r, 5));
          expect([1, 2, 3]).toContain(2);
        });
        it.skip("skipped", () => {});
        it("asymmetric", () => expect({ x: 1, y: 2 }).toEqual(expect.objectContaining({ x: 1 })));
        it("throws", () => expect(() => { throw new Error("boom"); }).toThrow("boom"));
      });
    }
  }
});

const logged = [];
const realError = console.error;
console.error = (...args) => logged.push(args.join(" "));
const updates = [];
const midRun = [];
const files = await runTests({
  onUpdate: f => {
    updates.push(f.length);
    midRun.push(summarize(f));
  }
});
console.error = realError;
assert.equal(logged.length, 1, "one failure, one console line");
assert.match(logged[0], /Temper \| ✘ .*math › fails with a message/);
assert.match(logged[0], /expected 2 to be 3/);
assert.ok(!/\u001b\[/.test(logged[0]), "no colour codes in the log");
assert.ok(!/u001b/i.test(logged[0]), "no escaped colour codes in the full object either");
assert.match(logged[0], /Full error object:/);

// a long object is not shortened in the failure message
registerPackage({
  id: "long",
  apiVersion: API_VERSION,
  files: {
    "l.test.ts": async () => {
      const big = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`key${i}`, i]));
      describe("long", () => it("shows everything", () => expect(big).toEqual({})));
    }
  }
});
const longLogged = [];
console.error = (...args) => longLogged.push(args.join(" "));
await runTests({ packageIds: ["long"] });
console.error = realError;
assert.match(longLogged[0], /key29/, "the last key of a 30-key object is in the message");
assert.ok(!/…\(\d+\)/.test(longLogged[0]), "nothing is replaced by an ellipsis count");
const s = summarize(files);
console.log(JSON.stringify(s, null, 2));
assert.equal(s.total, 7);
assert.equal(s.passed, 5);
assert.equal(s.failed, 1);
assert.equal(s.skipped, 1);
assert.equal(s.pending, 0, "nothing is pending once the run is over");
assert.match(s.failures[0].message, /expected 2 to be 3/);
assert.equal(hookRuns, 1);
assert.ok(updates.length > 0, "onUpdate fired");
// Mid-run, a test that hasn't run yet is pending, never skipped: skipped stays at the one it.skip
assert.ok(midRun.some(m => m.pending > 0), "something was pending mid-run");
assert.ok(midRun.every(m => m.skipped <= 1), "pending tests are not counted as skipped");
assert.equal(midRun.at(-1).pending, 0);
assert.equal(typeof globalThis.describe, "undefined", "globals are removed after the run");
// a loader that only registers the first time (a cached module) is reported, not silently empty
let first = true;
registerPackage({
  id: "cached",
  apiVersion: API_VERSION,
  files: {
    "c.test.ts": async () => {
      if (!first) return;
      first = false;
      describe("c", () => it("ok", () => {}));
    }
  }
});
const again1 = summarize(await runTests({ packageIds: ["cached"] }));
assert.equal(again1.failed, 0);
const again2 = summarize(await runTests({ packageIds: ["cached"] }));
assert.equal(again2.failed, 1);
assert.match(again2.failures[0].message, /freshly evaluated/);

// the demo package runs a second time too (its loader re-registers each call)
const second = summarize(await runTests({ packageIds: ["demo"] }));
assert.equal(second.total, 7);
assert.equal(second.passed, 5);

// running part of the tests: one file, one test, and keeping the results of the rest
const only = await runTests({ files: ["demo:a.foundry.test.ts"] });
assert.equal(only.length, 1);
assert.equal((await runTests({ files: ["demo:nope.test.ts"] })).length, 0);

const full = await runTests({ packageIds: ["demo"] });
const allTests = [];
const collect = t => (t.type === "test" ? allTests.push(t) : t.tasks?.forEach(collect));
full.forEach(collect);
const adds = allTests.find(t => t.name === "adds");
const failing = allTests.find(t => t.name === "fails with a message");

const part = await runTests({
  packageIds: ["demo"],
  files: ["demo:a.foundry.test.ts"],
  testIds: [adds.id]
});
const ranOnly = summarize(part);
assert.equal(ranOnly.passed, 1, "only the chosen test ran");
assert.equal(ranOnly.failed, 0);

// the other results are put back, not shown as skipped
const merged = summarize(mergeResults(full, part, true));
assert.equal(merged.passed, 5);
assert.equal(merged.failed, 1);
assert.equal(merged.skipped, 1);
assert.equal(merged.pending, 0);

// re-running only the failed test keeps the passes
const rerun = await runTests({
  packageIds: ["demo"],
  files: ["demo:a.foundry.test.ts"],
  testIds: [failing.id]
});
const afterRerun = summarize(mergeResults(merged ? full : null, rerun, true));
assert.equal(afterRerun.failed, 1);
assert.equal(afterRerun.passed, 5);

// with nothing earlier, a test that was left out is "not run yet", not skipped
const noEarlier = summarize(mergeResults(null, part, true));
assert.equal(noEarlier.passed, 1);
assert.equal(noEarlier.pending, 5);
assert.equal(noEarlier.skipped, 1);

// coverage: counters kept by instrumented code in globalThis.__coverage__
// (the libraries it reads them with come from the package, not from Temper)
provideCoverageLibs({ libCoverage, traceMapping });
assert.equal(coverageAvailable(), false, "no coverage until the code is instrumented");
assert.equal(coverageSummary(), null);
assert.equal(coverageData(), null);

const loc = line => ({ start: { line, column: 0 }, end: { line, column: 10 } });
globalThis.__coverage__ = {
  "G:/project/systems/rifts/src/module/thing.ts": {
    path: "G:/project/systems/rifts/src/module/thing.ts",
    statementMap: { 0: loc(1), 1: loc(2), 2: loc(3), 3: loc(4) },
    fnMap: { 0: { name: "a", decl: loc(1), loc: loc(1), line: 1 }, 1: { name: "b", decl: loc(3), loc: loc(3), line: 3 } },
    branchMap: { 0: { type: "if", loc: loc(2), locations: [loc(2), loc(2)], line: 2 } },
    s: { 0: 1, 1: 1, 2: 0, 3: 0 },
    f: { 0: 1, 1: 0 },
    b: { 0: [1, 0] }
  }
};
assert.equal(coverageAvailable(), true);
const cov = coverageSummary();
assert.equal(cov.total.statements.pct, 50);
assert.equal(cov.total.functions.pct, 50);
assert.equal(cov.total.branches.pct, 50);
assert.equal(cov.total.lines.covered, 2);
assert.equal(cov.files.length, 1);
assert.equal(cov.files[0].file, "src/module/thing.ts", "shown from src/ on");

// which lines ran: line 1 and 2 ran, 3 and 4 did not; line 2 has a branch that only half ran
const lines = lineCoverage("G:/project/systems/rifts/src/module/thing.ts");
assert.equal(lines.hits[1], 1);
assert.equal(lines.hits[3], 0);
assert.deepEqual(lines.partial, [2], "a hit line with a branch not taken is partial");
assert.equal(lineCoverage("G:/nope.ts"), null);
assert.equal(cov.files[0].path, "G:/project/systems/rifts/src/module/thing.ts", "the full name is kept to look the file up");

// positions are in the transformed code: a source map kept with the file moves them to the original
// lines. Here transformed line 1 is original line 10, line 2 is 11, and line 3 has no original.
globalThis.__coverage__["G:/project/systems/rifts/src/module/moved.ts"] = {
  path: "G:/project/systems/rifts/src/module/moved.ts",
  inputSourceMap: { version: 3, sources: ["moved.ts"], names: [], mappings: "AASA;AACA" },
  statementMap: { 0: loc(1), 1: loc(2), 2: loc(3) },
  fnMap: {},
  // an if with no else records the else branch with no position at all (this once crashed the report)
  branchMap: { 0: { type: "if", loc: loc(2), locations: [loc(2), { start: {}, end: {} }] } },
  s: { 0: 3, 1: 0, 2: 0 },
  f: {},
  b: { 0: [0, 0] }
};
const moved = lineCoverage("G:/project/systems/rifts/src/module/moved.ts");
assert.equal(moved.hits[10], 3, "transformed line 1 is shown as original line 10");
assert.equal(moved.hits[11], 0);
assert.equal(moved.hits[1], undefined, "nothing is left on the transformed line numbers");
assert.equal(Object.keys(moved.hits).length, 2, "a statement with no original position is left out");
const withMoved = coverageSummary();
assert.equal(withMoved.files.find(f => f.file === "src/module/moved.ts").statements.total, 2);
delete globalThis.__coverage__["G:/project/systems/rifts/src/module/moved.ts"];

// the gaps report: what never ran, file by file, in a form that can be read and acted on
assert.equal(ranges([3, 4, 5, 9, 11, 12, 4]), "3-5, 9, 11-12");
assert.deepEqual(missedFunctions("G:/project/systems/rifts/src/module/thing.ts"), [{ name: "b", line: 3 }]);
const report = coverageReport(coverageSummary());
assert.match(report, /^# Coverage report \(Temper\)/);
assert.match(report, /## src\/module\/thing\.ts — lines 50\.0%, 2 not run/);
assert.match(report, /missed: 3-4/);
assert.match(report, /partial: 2/);
assert.match(report, /functions: b \(line 3\)/);

const saved = coverageData();
assert.notEqual(saved, globalThis.__coverage__, "the saved data is a copy");
resetCoverage();
assert.equal(coverageSummary().total.statements.covered, 0, "a reset zeroes every counter");
assert.equal(saved["G:/project/systems/rifts/src/module/thing.ts"].s[0], 1, "...but not the copy");
delete globalThis.__coverage__;

// component tests: told apart by name, and left out (never loaded) when switched off
assert.equal(isComponentTestFile("ui/a.component.foundry.test.ts"), true);
assert.equal(isComponentTestFile("ui/a.foundry.test.ts"), false);
let componentLoads = 0;
registerPackage({
  id: "components",
  apiVersion: API_VERSION,
  files: {
    "plain.test.ts": async () => { describe("plain", () => { it("runs", () => {}); }); },
    "panel.component.test.ts": async () => {
      componentLoads++;
      describe("panel", () => { it("mounts", () => {}); });
    }
  }
});
const withComponents = await runTests({ packageIds: ["components"] });
assert.equal(componentLoads, 1, "loaded when not skipped");
assert.equal(summarize(withComponents).total, 2);
const withoutComponents = await runTests({ packageIds: ["components"], skipComponentTests: true });
assert.equal(componentLoads, 1, "not loaded at all when skipped");
assert.equal(summarize(withoutComponents).total, 1);

// a test that skips itself says why: the reason is kept with the skip
registerPackage({
  id: "reasons",
  apiVersion: API_VERSION,
  files: {
    "r.foundry.test.ts": async () => {
      describe("scene", () => {
        beforeEach(ctx => ctx.skip(true, "a missile is in flight"));
        it("moves the missile", () => {});
      });
      describe("plain", () => {
        it("runs", () => {});
        it.skip("is skipped with no reason", () => {});
      });
    }
  }
});
const reasoned = summarize(await runTests({ packageIds: ["reasons"] }));
assert.equal(reasoned.skipped, 2);
assert.equal(reasoned.passed, 1);
assert.equal(reasoned.failed, 0);
assert.deepEqual(
  reasoned.skips.map(skip => skip.reason),
  ["a missile is in flight", undefined],
  "the reason is kept for the test that gave one"
);

// A package's own testTimeout is the default for a run of it (the run may still ask for another)
registerPackage({
  id: "slowpkg",
  apiVersion: API_VERSION,
  testTimeout: 8000,
  files: {
    "slow.foundry.test.ts": async () => {
      describe("slow", () => it("takes 5.3 s", async () => { await new Promise(r => setTimeout(r, 5300)); }));
    }
  }
});
registerPackage({
  id: "quickpkg",
  apiVersion: API_VERSION,
  files: {
    "quick.foundry.test.ts": async () => {
      describe("quick", () => it("takes 150 ms", async () => { await new Promise(r => setTimeout(r, 150)); }));
    }
  }
});
assert.equal(summarize(await runTests({ packageIds: ["slowpkg"] })).failed, 0, "a package's own timeout is the default");
assert.equal(summarize(await runTests({ packageIds: ["slowpkg"], testTimeout: 50 })).failed, 1, "the run's own testTimeout wins");
assert.equal(summarize(await runTests({ packageIds: ["quickpkg"], testTimeout: 50 })).failed, 1);
assert.equal(packageTimeout([8000, 9000]), 9000);
assert.equal(packageTimeout(), 5000);

// A hook that fails (beforeAll, afterAll) is a failure of its group, and says so on the skipped tests
registerPackage({
  id: "hooks",
  apiVersion: API_VERSION,
  files: {
    "hooks.foundry.test.ts": async () => {
      describe("setup breaks", () => {
        beforeAll(() => { throw new Error("no actor"); });
        it("never runs", () => {});
      });
      describe("cleanup breaks", () => {
        afterAll(() => { throw new Error("could not clean up"); });
        it("runs fine", () => {});
      });
    }
  }
});
const realErr = console.error;
console.error = () => {};
const hooked = summarize(await runTests({ packageIds: ["hooks"] }));
console.error = realErr;
assert.equal(hooked.passed, 1);
assert.equal(hooked.skipped, 1);
assert.equal(hooked.failed, 2, "each failed hook counts as a failure");
assert.deepEqual(hooked.failures.map(f => f.message).sort(), ["could not clean up", "no actor"]);
assert.match(hooked.skips[0].reason, /setup breaks.*failed: no actor/);

console.log("smoke ok");
