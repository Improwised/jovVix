<template>
  <NuxtImg
    v-if="media === 'image'"
    :src="text"
    alt="Answer picture"
    class="an-pic"
  />
  <code v-else-if="media === 'code'">{{ text }}</code>
  <template v-else>{{ text }}</template>
</template>

<script setup>
/* An answer as it was written: words, a picture or a line of code. */
defineProps({
  text: { type: String, default: "" },
  media: { type: String, default: "text" },
});
</script>
