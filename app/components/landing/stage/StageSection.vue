<template>
  <section
    data-stage-section
    class="flex min-h-[92vh] items-center py-[6vh] max-[860px]:min-h-screen max-[860px]:items-start max-[860px]:pt-[4vh]"
  >
    <div class="stage-wrap" :class="{ 'flex justify-end': side === 'right' }">
      <div
        class="flex w-[min(clamp(540px,40vw,640px),100%)] flex-col gap-5 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,30px)] shadow-brutal"
      >
        <StageEyebrow>{{ eyebrow }}</StageEyebrow>
        <h2
          class="font-stage-display text-[clamp(1.6rem,3.6vw,2.9rem)] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
        >
          {{ title }}
        </h2>
        <slot name="lead" />
        <p
          v-if="lede"
          class="max-w-[46ch] text-[clamp(1rem,1.5vw,1.2rem)] text-jv-muted"
        >
          {{ lede }}
        </p>
        <ul v-if="ticks.length" class="flex flex-col gap-2.5">
          <li
            v-for="tick in ticks"
            :key="tick"
            class="flex items-start gap-2.5"
          >
            <Check
              class="mt-[.2em] size-[1.15em] flex-none text-jv-accent-green"
              :stroke-width="3"
              aria-hidden="true"
            />
            <span>{{ tick }}</span>
          </li>
        </ul>
        <slot />
      </div>
    </div>
  </section>
</template>

<script setup>
import { Check } from "lucide-vue-next";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";

// A paper card floating over one camera angle of the stage.
defineProps({
  eyebrow: { type: String, required: true },
  title: { type: String, required: true },
  lede: { type: String, default: "" },
  ticks: { type: Array, default: () => [] },
  side: { type: String, default: "left" },
});
</script>
