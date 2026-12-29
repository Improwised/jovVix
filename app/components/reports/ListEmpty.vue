<script setup>
import { ClipboardList } from "lucide-vue-next";

defineProps({
  title: { type: String, required: true },
  description: { type: String, default: "" },
  icon: { type: [Object, Function], default: () => ClipboardList },
});
</script>

<template>
  <div class="rpt-empty" role="status">
    <span class="rpt-emic" aria-hidden="true"><component :is="icon" /></span>
    <b>{{ title }}</b>
    <span v-if="description" class="rp-note">{{ description }}</span>
  </div>
</template>
