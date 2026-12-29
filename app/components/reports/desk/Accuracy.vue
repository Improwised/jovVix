<template>
  <span class="rpt-acc" data-l="Accuracy">
    <template v-if="Number.isFinite(percent)">
      <b class="rp-num" :title="`${percent.toFixed(2)}%`"
        >{{ percent.toFixed(0) }}%</b
      >
      <span class="rp-meter" aria-hidden="true"
        ><i :class="accuracyTone(percent)" :style="{ width: `${percent}%` }"></i
      ></span>
    </template>
    <b v-else>—</b>
  </span>
</template>

<script setup>
import { accuracyTone } from "@/composables/reportsDesk";

defineProps({ percent: { type: Number, default: NaN } });
</script>
