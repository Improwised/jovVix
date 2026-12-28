<template>
  <!-- Headings over the stage are solid cards: nothing readable shows through something readable. -->
  <div
    class="flex max-w-[720px] flex-col gap-3 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-[22px] py-[18px] shadow-brutal"
  >
    <StageEyebrow>{{ eyebrow }}</StageEyebrow>
    <component
      :is="tag"
      class="font-stage-display text-[clamp(1.6rem,3.6vw,2.9rem)] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
    >
      {{ title }}
    </component>
  </div>
</template>

<script setup>
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";

defineProps({
  eyebrow: { type: String, required: true },
  title: { type: String, required: true },
  // The page's own heading is an h1; a section's is an h2.
  tag: { type: String, default: "h2" },
});
</script>
