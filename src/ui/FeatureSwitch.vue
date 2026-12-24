<script setup lang="ts">
/** One optional feature of Temper: a switch, what it is doing, and a line saying what it needs or does */
defineProps<{
  label: string;
  on: boolean;
  /** Greyed out while the switch is being thrown (coverage reloads the page) */
  busy?: boolean;
  title: string;
  hint?: string;
}>();
defineEmits<{ toggle: [] }>();
</script>

<template>
  <div class="tp-feature">
    <button
      type="button"
      role="switch"
      class="tp-switch"
      :aria-checked="on"
      :disabled="busy"
      :title="title"
      @click="$emit('toggle')"
    >
      <span class="tp-switch-track"><span class="tp-switch-knob"></span></span>
      <span>{{ label }}</span>
    </button>
    <span v-if="hint" class="tp-hint">{{ hint }}</span>
  </div>
</template>
