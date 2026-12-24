<script setup lang="ts">
import { computed, provide } from "vue";
import CoveragePanel from "./CoveragePanel.vue";
import TreeNode from "./TreeNode.vue";
import { copyText } from "./copy-text";
import { allErrorLines, failedTarget } from "./snapshot";
import type { RunTarget } from "./snapshot";
import { meta, summary, tree } from "./view-store";

const props = defineProps<{
  onRun: (target?: RunTarget) => void;
  /** Turns coverage on or off; the page reloads when it works, so only a failure comes back */
  onCoverage: (on: boolean) => Promise<void>;
  /** The gaps in the coverage as text, or null when there is none */
  onReport: () => string | null;
}>();

// Every row's run button runs its own target
provide("runTarget", (target: RunTarget) => props.onRun(target));

const summaryText = computed(() => {
  const s = summary.value;
  if (!s) return "";
  const base = `${s.passed} passed, ${s.failed} failed, ${s.skipped} skipped`;
  return s.pending ? `${base}, ${s.pending} to run` : base;
});

const failed = computed(() => failedTarget(tree.value));
const errorLines = computed(() => allErrorLines(tree.value));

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
      <span>API {{ meta.version }} · {{ meta.packages.join(", ") || "no packages" }}</span>
      <span class="tp-summary">{{ summaryText }}</span>
    </div>
    <div class="tp-body">
      <CoveragePanel :on-toggle="props.onCoverage" :on-report="props.onReport" />
      <p v-for="problem in meta.refused" :key="problem.id" class="tp-err">{{ problem.reason }}</p>
      <p v-if="!tree.length">No run yet.</p>
      <ul v-else>
        <TreeNode v-for="node in tree" :key="node.id" :node="node" />
      </ul>
    </div>
  </section>
</template>
