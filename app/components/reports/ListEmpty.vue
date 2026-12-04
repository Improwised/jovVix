<script setup>
import { ClipboardList } from "lucide-vue-next";

defineProps({
  title: { type: String, required: true },
  description: { type: String, required: true },
});
</script>

<template>
  <div
    class="jv-border-rough grid justify-items-center gap-3 bg-jv-white px-5 py-8 text-center shadow-brutal-sm sm:py-10"
    role="status"
  >
    <span
      class="grid size-11 place-items-center rounded-full border-2 border-jv-ink bg-jv-yellow/60 text-jv-ink"
      aria-hidden="true"
    >
      <ClipboardList class="size-6" :stroke-width="2.2" />
    </span>
    <p class="font-headings text-[24px] font-bold leading-tight text-jv-ink">
      {{ title }}
    </p>
    <p class="max-w-sm text-[15px] font-semibold text-jv-muted">
      {{ description }}
    </p>
  </div>
</template>
