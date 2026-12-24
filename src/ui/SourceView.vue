<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { lineCoverage } from "../coverage";
import { fetchSource } from "../coverage-source";

const props = defineProps<{ path: string; file: string }>();

type Kind = "hit" | "miss" | "part" | "none";
interface Row {
  line: number;
  text: string;
  kind: Kind;
  count: number | null;
}

const lines = ref<string[] | null>(null);
const loaded = ref(false);
const onlyMissed = ref(true);
const data = lineCoverage(props.path);

onMounted(async () => {
  lines.value = await fetchSource(props.file);
  loaded.value = true;
});

const kindOf = (line: number): Kind => {
  const hits = data?.hits[line];
  if (hits === undefined) return "none";
  if (hits === 0) return "miss";
  return data!.partial.includes(line) ? "part" : "hit";
};

/** Line numbers that are never run or only partly run */
const missed = computed(() =>
  Object.keys(data?.hits ?? {})
    .map(Number)
    .filter(line => kindOf(line) !== "hit")
    .sort((a, b) => a - b)
);

/** 3, 4, 5, 9 -> "3-5, 9" */
const ranges = computed(() => {
  const parts: string[] = [];
  let start = 0;
  let previous = 0;
  const close = () => {
    if (start) parts.push(start === previous ? `${start}` : `${start}-${previous}`);
  };
  for (const line of missed.value) {
    if (start && line === previous + 1) previous = line;
    else {
      close();
      start = previous = line;
    }
  }
  close();
  return parts.join(", ");
});

/** The lines to show: every line, or only the missed ones with a line of context either side */
const rows = computed<(Row | null)[]>(() => {
  if (!lines.value) return [];
  const all: Row[] = lines.value.map((text, index) => ({
    line: index + 1,
    text,
    kind: kindOf(index + 1),
    count: data?.hits[index + 1] ?? null
  }));
  if (!onlyMissed.value) return all;
  const keep = new Set<number>();
  for (const line of missed.value) {
    for (const near of [line - 1, line, line + 1]) if (near >= 1 && near <= all.length) keep.add(near);
  }
  const shown: (Row | null)[] = [];
  let previous = 0;
  for (const line of [...keep].sort((a, b) => a - b)) {
    if (previous && line > previous + 1) shown.push(null);
    shown.push(all[line - 1]!);
    previous = line;
  }
  return shown;
});
</script>

<template>
  <div class="tp-src">
    <p v-if="!data" class="tp-hint">No counters for this file.</p>
    <template v-else>
      <p class="tp-hint">
        <template v-if="missed.length">Lines not (fully) run: {{ ranges }}</template>
        <template v-else>Every line ran.</template>
      </p>
      <p v-if="loaded && !lines" class="tp-hint">The source couldn't be loaded (it needs the dev server).</p>
      <template v-else-if="lines">
        <button type="button" class="tp-src-toggle" @click="onlyMissed = !onlyMissed">
          {{ onlyMissed ? "Show every line" : "Show only the lines not run" }}
        </button>
        <div class="tp-src-code">
          <template v-for="(row, index) in rows" :key="row ? row.line : `gap${index}`">
            <div v-if="!row" class="tp-src-gap">…</div>
            <div v-else :class="['tp-src-line', `tp-src-${row.kind}`]">
              <span class="tp-src-n">{{ row.line }}</span>
              <span class="tp-src-c">{{ row.count ?? "" }}</span>
              <span class="tp-src-t">{{ row.text }}</span>
            </div>
          </template>
        </div>
      </template>
    </template>
  </div>
</template>
