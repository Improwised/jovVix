<template>
  <div class="an-wait">
    <div class="pq-glass" :role="failed ? 'alert' : 'status'">
      <LoaderCircle v-if="busy" class="animate-spin" aria-hidden="true" />
      <b>{{ title }}</b>
      <span>{{ text }}</span>
    </div>
  </div>
</template>

<script setup>
import { LoaderCircle } from "lucide-vue-next";

/* Nothing to put on the results screen yet: says why, in the middle of the room. */
defineProps({
  title: { type: String, required: true },
  text: { type: String, default: "" },
  busy: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
});
</script>
