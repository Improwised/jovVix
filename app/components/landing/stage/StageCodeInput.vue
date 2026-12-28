<template>
  <span
    class="group relative flex rounded-[10px] [perspective:600px]"
    :class="big ? 'justify-center gap-2 pb-0.5 pt-1.5' : 'gap-1.5'"
  >
    <input
      :id="id || undefined"
      ref="input"
      :value="modelValue"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      maxlength="6"
      :disabled="disabled"
      :aria-label="id ? undefined : '6-digit invitation code'"
      :aria-describedby="describedby || undefined"
      class="absolute inset-0 size-full cursor-text border-0 p-0 text-[16px] opacity-0 outline-none"
      @input="onInput"
    />
    <span
      v-for="(digit, i) in digits"
      :key="`${i}:${digit}`"
      aria-hidden="true"
      class="grid place-items-center border-jv-ink font-stage-display font-bold leading-none tabular-nums shadow-brutal-sm transition-[transform,background-color] duration-150"
      :class="[
        big
          ? 'h-16 w-[clamp(36px,11vw,52px)] rounded-[11px] border-[2.5px] text-[1.7rem]'
          : 'h-[46px] w-[clamp(30px,8.4vw,38px)] rounded-[9px] border-2 text-[1.25rem]',
        i === 3 ? (big ? 'ml-3' : 'ml-2') : '',
        digit ? 'stage-flip' : '',
        lit ? 'bg-jv-yellow' : bad && !digit ? 'bg-jv-salmon' : 'bg-jv-white',
        i === cursor && !lit
          ? 'group-focus-within:-translate-y-[3px] group-focus-within:bg-jv-yellow-soft'
          : '',
      ]"
    >
      {{ digit }}
    </span>
  </span>
</template>

<script setup>
import { computed, ref } from "vue";

// Six paper tiles. One real input sits invisibly over them, so typing, paste, backspace
// and mobile number pads all behave natively; the tiles only draw what it holds.
const props = defineProps({
  modelValue: { type: String, default: "" },
  id: { type: String, default: "" },
  describedby: { type: String, default: "" },
  big: { type: Boolean, default: false },
  // An incomplete code was submitted: the empty tiles turn salmon.
  bad: { type: Boolean, default: false },
  // The ticket is stamped: every tile turns yellow.
  lit: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(["update:modelValue"]);

const input = ref(null);
const digits = computed(() =>
  Array.from({ length: 6 }, (_, i) => props.modelValue[i] || "")
);
const cursor = computed(() => Math.min(props.modelValue.length, 5));

const onInput = (event) => {
  // Keep digits only so a pasted code like "123 456" still gives the right six digits.
  const value = event.target.value.replace(/\D/g, "").slice(0, 6);
  event.target.value = value;
  emit("update:modelValue", value);
};

defineExpose({ focus: () => input.value?.focus() });
</script>

<style scoped>
.stage-flip {
  animation: stage-flip 0.36s cubic-bezier(0.2, 0.9, 0.3, 1);
}

@keyframes stage-flip {
  from {
    transform: rotateX(-90deg);
  }
  60% {
    transform: rotateX(18deg);
  }
  to {
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage-flip {
    animation-duration: 0.01ms;
  }
}
</style>
