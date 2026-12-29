<template>
  <span class="rpt-when" :data-l="label">
    <template v-if="at">
      <b>{{ at.day }}</b>
      <small class="rp-num">{{ at.time }}</small>
    </template>
    <small v-else>{{ none }}</small>
  </span>
</template>

<script setup>
import { reportDay } from "@/composables/reportsDesk";

const props = defineProps({
  value: { type: [String, Number, Date], default: null },
  label: { type: String, required: true },
  none: { type: String, default: "—" },
});
const at = computed(() => reportDay(props.value));
</script>
