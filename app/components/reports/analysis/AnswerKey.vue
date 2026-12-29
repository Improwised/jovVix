<template>
  <span
    v-for="i in at"
    :key="i"
    class="an-key"
    :style="{ '--c': ANSWER_COLORS[i] }"
    >{{ ANSWER_LETTERS[i] }}</span
  >
</template>

<script setup>
/* The letter tile of an answer, in the colour its block has on the stage. */
defineProps({ at: { type: Array, required: true } });
</script>
