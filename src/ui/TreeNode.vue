<script setup lang="ts">
import { inject } from "vue";
import { copyText } from "./copy-text";
import type { NodeView, RunTarget } from "./snapshot";

defineProps<{ node: NodeView }>();

const runTarget = inject<(target: RunTarget) => void>("runTarget", () => {});

/** A click on a failed test's error text copies its name and full error */
async function copyFailure(node: NodeView): Promise<void> {
  if (!node.errorText) return;
  const ok = await copyText(node.errorText);
  if (ok) ui.notifications?.info("Temper | Copied the error to the clipboard");
  else ui.notifications?.warn("Temper | Could not copy the error (it is in the console)");
}

const STATE_CLASS = {
  pass: "tp-pass",
  fail: "tp-fail",
  run: "tp-run",
  skip: "tp-skip",
  pending: "tp-wait"
} as const;

const RUN_LABEL = {
  package: "Run this package",
  file: "Run this file",
  suite: "Run this group",
  test: "Run this test"
} as const;
</script>

<template>
  <li v-if="node.kind === 'test'" :class="STATE_CLASS[node.state]">
    {{ node.name }}
    <button type="button" class="tp-go" :title="RUN_LABEL.test" @click.stop="runTarget(node.run)">▶</button>
    <div v-if="node.note" class="tp-note">{{ node.note }}</div>
    <div v-if="node.error" class="tp-err tp-copy" title="Click to copy the error" @click="copyFailure(node)">
      {{ node.error }}
    </div>
  </li>
  <li v-else>
    <div :class="['tp-suite', `tp-${node.kind}`]">
      {{ node.name }}
      <button type="button" class="tp-go" :title="RUN_LABEL[node.kind]" @click="runTarget(node.run)">▶</button>
    </div>
    <div v-if="node.error" class="tp-err tp-copy" title="Click to copy the error" @click="copyFailure(node)">
      {{ node.error }}
    </div>
    <ul>
      <TreeNode v-for="child in node.children" :key="child.id" :node="child" />
    </ul>
  </li>
</template>
