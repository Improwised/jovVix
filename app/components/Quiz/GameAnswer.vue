<template>
  <!-- One answer of a live question: a coloured key and what it stands for. A button while
       it can be picked, a plain tile for a host who only watches and after the reveal. -->
  <component
    :is="pickable ? 'button' : 'div'"
    :type="pickable ? 'button' : undefined"
    :disabled="pickable ? disabled : undefined"
    :data-answer="index"
    class="relative flex w-full items-center gap-3 rounded-[14px] border-[2.5px] border-jv-ink p-3.5 text-left font-stage text-[1.02rem] font-bold leading-tight text-jv-ink [transition:transform_.08s,box-shadow_.08s,opacity_.3s,background-color_.3s]"
    :class="[
      tone,
      state === 'picked'
        ? 'translate-y-[5px] shadow-[0_1px_0_var(--jv-ink)]'
        : 'shadow-[0_6px_0_var(--jv-ink)]',
      pickable && !disabled
        ? 'cursor-pointer active:translate-y-[5px] active:shadow-[0_1px_0_var(--jv-ink)]'
        : '',
      state === 'dim' ? 'opacity-40' : '',
      state === 'wrong' ? 'game-answer-shake' : '',
    ]"
  >
    <span
      class="grid size-9 flex-none place-items-center rounded-[9px] border-2 border-jv-ink font-stage-display text-[.95rem] font-extrabold leading-none"
      :style="{ background: keyColor }"
    >
      {{ letter }}
    </span>
    <span class="min-w-0 flex-1">
      <slot />
    </span>
    <span
      v-if="note"
      class="flex-none rounded-full border-[1.5px] border-jv-ink bg-jv-yellow px-[.75em] py-[.45em] text-[.68rem] font-semibold leading-none"
    >
      {{ note }}
    </span>
  </component>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({
  // The option's number: 1 is A.
  index: { type: Number, required: true },
  // idle | picked (the player's choice, before the answer is known) | right | wrong | dim
  state: { type: String, default: "idle" },
  pickable: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  // A small label on the right, such as "Your pick".
  note: { type: String, default: "" },
});

// The same colours as the answer blocks on the stage. A survey can have more than four
// options, so there are six.
const KEYS = [
  "var(--jv-coral)",
  "var(--jv-yellow)",
  "var(--jv-mint)",
  "var(--jv-lavender)",
  "var(--jv-salmon)",
  "var(--jv-yellow-soft)",
];
const keyColor = computed(() =>
  props.state === "right"
    ? "var(--jv-white)"
    : KEYS[(props.index - 1) % KEYS.length]
);
const letter = computed(() => String.fromCharCode(64 + props.index));
const tone = computed(
  () =>
    ({
      picked: "bg-jv-yellow-soft",
      right: "bg-jv-mint",
      wrong: "bg-jv-salmon",
    })[props.state] || "bg-jv-white"
);
</script>

<style scoped>
.game-answer-shake {
  animation: game-answer-shake 0.4s;
}
@keyframes game-answer-shake {
  25% {
    translate: -6px 0;
  }
  50% {
    translate: 6px 0;
  }
  75% {
    translate: -3px 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .game-answer-shake {
    animation: none;
  }
}
</style>
