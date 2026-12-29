<template>
  <div ref="root" class="rpt-tabs" role="group" :aria-label="label">
    <i class="rpt-pill" :class="{ moves }" :style="pill" aria-hidden="true"></i>
    <button
      v-for="tab in tabs"
      :key="tab.value"
      type="button"
      :aria-pressed="tab.value === modelValue"
      @click="$emit('update:modelValue', tab.value)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<script setup>
import { useResizeObserver } from "@vueuse/core";

const props = defineProps({
  modelValue: { type: String, required: true },
  tabs: { type: Array, required: true },
  label: { type: String, required: true },
});
defineEmits(["update:modelValue"]);

const root = ref(null),
  pill = ref({ opacity: 0 }),
  /* it slides from tab to tab, but simply is there when the page opens */
  moves = ref(false);
const place = () => {
  const tab = root.value?.querySelector('[aria-pressed="true"]');
  if (!tab) return;
  pill.value = {
    width: `${tab.offsetWidth}px`,
    transform: `translateX(${tab.offsetLeft}px)`,
  };
};
useResizeObserver(root, place);
onMounted(place);
watch(
  () => props.modelValue,
  () => {
    moves.value = true;
    place();
  },
  { flush: "post" }
);
</script>
