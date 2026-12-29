<template>
  <span class="pq-chip" :class="TONES[status.tone]">{{ status.label }}</span>
</template>

<script setup>
/* How one answer went, in a word. */
const props = defineProps({
  question: { type: Object, required: true },
  pick: { type: Object, default: null },
});
const TONES = { ok: "mint", no: "coral", sv: "lav", sk: "" };
const status = computed(() => answerStatus(props.question, props.pick));
</script>
