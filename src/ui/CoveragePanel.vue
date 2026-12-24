<script setup lang="ts">
import { computed, ref } from "vue";
import type { CoverageMetric } from "../coverage";
import SourceView from "./SourceView.vue";
import { copyText } from "./copy-text";
import { coverage, coverageError, meta } from "./view-store";

const props = defineProps<{
  /** Turns coverage on or off; the page reloads when it works, so only a failure comes back */
  onToggle: (on: boolean) => Promise<void>;
  /** The gaps in the coverage as text, or null when there is none */
  onReport: () => string | null;
}>();

/** Copies the gaps report, to paste where it can be read and acted on */
async function copyReport(): Promise<void> {
  const report = props.onReport();
  if (!report) return;
  const ok = await copyText(report);
  if (ok) ui.notifications?.info("Temper | Copied the coverage report to the clipboard");
  else ui.notifications?.warn("Temper | Could not copy the coverage report: use Save instead");
}

/** Saves the gaps report as a Markdown file through the browser's download */
function saveReport(): void {
  const report = props.onReport();
  if (!report) return;
  const url = URL.createObjectURL(new Blob([report], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "temper-coverage.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const switching = ref(false);
const switchError = ref("");

async function toggle(): Promise<void> {
  switching.value = true;
  switchError.value = "";
  try {
    await props.onToggle(!meta.value.coverageAvailable);
  } catch (error) {
    switchError.value = error instanceof Error ? error.message : String(error);
    switching.value = false;
  }
}

const filter = ref("");
const open = ref<string | null>(null);
const LIMIT = 300;

const pct = (metric: CoverageMetric): string =>
  metric.pct === null ? "-" : `${metric.pct.toFixed(1)}%`;

/** Files with the least covered first, so the gaps are at the top */
const rows = computed(() => {
  const text = filter.value.trim().toLowerCase();
  return (coverage.value?.files ?? [])
    .filter(row => !text || row.file.toLowerCase().includes(text))
    .sort((a, b) => (a.lines.pct ?? 101) - (b.lines.pct ?? 101) || a.file.localeCompare(b.file));
});
const shown = computed(() => rows.value.slice(0, LIMIT));
const level = (metric: CoverageMetric): string =>
  metric.pct === null ? "" : metric.pct >= 80 ? "tp-cov-high" : metric.pct >= 50 ? "tp-cov-mid" : "tp-cov-low";
const toggleFile = (path: string): void => {
  open.value = open.value === path ? null : path;
};
</script>

<template>
  <section class="tp-cov-wrap">
    <div class="tp-cov-head">
      <button
        v-if="meta.coverageSwitchable || meta.coverageAvailable"
        type="button"
        role="switch"
        class="tp-switch"
        :aria-checked="meta.coverageAvailable"
        :disabled="switching"
        :title="
          meta.coverageAvailable
            ? 'Turn coverage off (Foundry reloads once)'
            : 'Turn coverage on (Foundry reloads once)'
        "
        @click="toggle"
      >
        <span class="tp-switch-track"><span class="tp-switch-knob"></span></span>
        <span>{{ switching ? "Reloading…" : meta.coverageAvailable ? "Coverage on" : "Coverage off" }}</span>
      </button>
      <span v-if="!meta.coverageAvailable && meta.coverageSwitchable" class="tp-hint">
        Turn it on, then run the tests.
      </span>
      <span v-else-if="meta.coverageAvailable && !coverage" class="tp-hint">
        Run the tests to see it.
      </span>
      <span v-else-if="!meta.coverageSwitchable && !meta.coverageAvailable" class="tp-hint">
        Needs Foundry opened through a Vite dev server that uses Temper's plugin.
      </span>
    </div>
    <p v-if="switchError" class="tp-err">{{ switchError }}</p>
    <p v-if="coverageError" class="tp-err">Coverage failed: {{ coverageError }}</p>
    <details v-if="coverage" class="tp-cov">
      <summary>
        Coverage:
        <b>{{ pct(coverage.total.lines) }}</b> lines ·
        {{ pct(coverage.total.statements) }} statements ·
        {{ pct(coverage.total.branches) }} branches ·
        {{ pct(coverage.total.functions) }} functions
      </summary>
      <div class="tp-cov-tools">
        <input v-model="filter" type="search" placeholder="Filter files" />
        <button type="button" title="Copy what is not covered, file by file, as text" @click="copyReport">
          Copy report
        </button>
        <button type="button" title="Save what is not covered as temper-coverage.md" @click="saveReport">
          Save report
        </button>
      </div>
      <p class="tp-hint">Click a file to see which of its lines ran.</p>
      <table class="tp-cov-table">
        <thead>
          <tr><th>File</th><th>Lines</th><th>Stmts</th><th>Branch</th><th>Funcs</th></tr>
        </thead>
        <tbody>
          <template v-for="row in shown" :key="row.path">
            <tr class="tp-cov-row" @click="toggleFile(row.path)">
              <td class="tp-cov-file">{{ row.file }}</td>
              <td :class="level(row.lines)">{{ pct(row.lines) }}</td>
              <td :class="level(row.statements)">{{ pct(row.statements) }}</td>
              <td :class="level(row.branches)">{{ pct(row.branches) }}</td>
              <td :class="level(row.functions)">{{ pct(row.functions) }}</td>
            </tr>
            <tr v-if="open === row.path">
              <td colspan="5"><SourceView :path="row.path" :file="row.file" /></td>
            </tr>
          </template>
        </tbody>
      </table>
      <p v-if="rows.length > LIMIT" class="tp-hint">
        Showing the {{ LIMIT }} least covered of {{ rows.length }} files: filter to narrow it down.
      </p>
    </details>
  </section>
</template>
