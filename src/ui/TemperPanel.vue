<script setup lang="ts">
import { computed, provide, ref } from "vue";
import CoveragePanel from "./CoveragePanel.vue";
import FeatureSwitch from "./FeatureSwitch.vue";
import TreeNode from "./TreeNode.vue";
import { copyText } from "./copy-text";
import { allErrorLines, allSkipLines, failedTarget } from "./snapshot";
import type { RunTarget } from "./snapshot";
import { coverage, meta, summary, tree } from "./view-store";

const props = defineProps<{
  onRun: (target?: RunTarget) => void;
  /** Turns coverage on or off; the page reloads when it works, so only a failure comes back */
  onCoverage: (on: boolean) => Promise<void>;
  /** The gaps in the coverage as text, or null when there is none */
  onReport: () => string | null;
  /** Switches the component test files on or off */
  onComponents: (on: boolean) => void;
}>();

// Every row's run button runs its own target
provide("runTarget", (target: RunTarget) => props.onRun(target));

const summaryText = computed(() => {
  const s = summary.value;
  if (!s) return "";
  const base = `${s.passed} passed, ${s.failed} failed, ${s.skipped} skipped`;
  return s.pending ? `${base}, ${s.pending} to run` : base;
});

const switching = ref(false);
const switchError = ref("");

/** Turns coverage on or off: the page reloads when it works, so only a failure comes back */
async function toggleCoverage(): Promise<void> {
  switching.value = true;
  switchError.value = "";
  try {
    await props.onCoverage(!meta.value.coverageAvailable);
  } catch (error) {
    switchError.value = error instanceof Error ? error.message : String(error);
    switching.value = false;
  }
}

const coverageHint = computed(() => {
  if (meta.value.coverageMissing && !meta.value.coverageAvailable) return meta.value.coverageMissing;
  if (meta.value.coverageAvailable) return coverage.value ? "" : "Run the tests to see it.";
  return meta.value.coverageSwitchable
    ? "Turn it on, then run the tests."
    : "Needs Foundry opened through a Vite dev server that uses Temper's plugin.";
});

const failed = computed(() => failedTarget(tree.value));
const errorLines = computed(() => allErrorLines(tree.value));
const skipLines = computed(() => allSkipLines(tree.value));

/** Copies every skipped test with the reason it gave, one per line */
async function copySkipped(): Promise<void> {
  const lines = skipLines.value;
  if (!lines.length) return;
  const ok = await copyText(lines.join("\n"));
  if (ok) ui.notifications?.info(`Temper | Copied ${lines.length} skipped test${lines.length === 1 ? "" : "s"} to the clipboard`);
  else ui.notifications?.warn("Temper | Could not copy the skipped tests");
}

/** Copies every error from the run, one per line */
async function copyErrors(): Promise<void> {
  const lines = errorLines.value;
  if (!lines.length) return;
  const ok = await copyText(lines.join("\n"));
  if (ok) ui.notifications?.info(`Temper | Copied ${lines.length} error${lines.length === 1 ? "" : "s"} to the clipboard`);
  else ui.notifications?.warn("Temper | Could not copy the errors");
}
</script>

<template>
  <section class="tp-root">
    <div class="tp-toolbar">
      <button type="button" @click="props.onRun()">Run all</button>
      <button
        type="button"
        :disabled="!failed"
        title="Run only the tests that failed"
        @click="failed && props.onRun(failed)"
      >
        Run failed
      </button>
      <button
        type="button"
        :disabled="!errorLines.length"
        title="Copy every error, one per line"
        @click="copyErrors"
      >
        Copy errors
      </button>
      <button
        type="button"
        :disabled="!skipLines.length"
        title="Copy every skipped test with the reason it gave, one per line"
        @click="copySkipped"
      >
        Copy skipped
      </button>
      <span>API {{ meta.version }} · {{ meta.packages.join(", ") || "no packages" }}</span>
      <span class="tp-summary">{{ summaryText }}</span>
    </div>
    <div class="tp-body">
      <div class="tp-features">
        <FeatureSwitch
          v-if="meta.componentTestFiles > 0"
          label="Component tests"
          :on="meta.componentTests"
          :title="
            meta.componentTests
              ? 'Component tests are included in runs. Click to leave them out.'
              : 'Component tests are left out of runs. Click to include them.'
          "
          :hint="`${meta.componentTestFiles} file${meta.componentTestFiles === 1 ? '' : 's'} that mount Vue components.`"
          @toggle="props.onComponents(!meta.componentTests)"
        />
        <FeatureSwitch
          v-if="meta.coverageSwitchable || meta.coverageAvailable"
          label="Coverage"
          :on="meta.coverageAvailable"
          :busy="switching"
          :title="
            meta.coverageAvailable
              ? 'Turn coverage off (Foundry reloads once)'
              : 'Turn coverage on (Foundry reloads once)'
          "
          :hint="switching ? 'Reloading…' : coverageHint"
          @toggle="toggleCoverage"
        />
        <p v-else-if="!meta.coverageAvailable" class="tp-hint">{{ coverageHint }}</p>
        <p v-if="switchError" class="tp-err">{{ switchError }}</p>
      </div>
      <CoveragePanel :on-report="props.onReport" />
      <p v-for="problem in meta.refused" :key="problem.id" class="tp-err">{{ problem.reason }}</p>
      <p v-if="!tree.length">No run yet.</p>
      <ul v-else>
        <TreeNode v-for="node in tree" :key="node.id" :node="node" />
      </ul>
    </div>
  </section>
</template>
