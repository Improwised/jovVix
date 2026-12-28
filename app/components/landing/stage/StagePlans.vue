<template>
  <section data-stage-section class="pb-[14vh] pt-[9vh]">
    <div class="stage-wrap">
      <StageHeading
        class="mb-[26px] max-w-[560px]!"
        eyebrow="Run it your way"
        title="Three ways to put Jovvix on stage."
      />
      <!-- A staircase of three: each card stands on a pillar, and the one to pick stands tallest. -->
      <div
        ref="stairs"
        class="-mt-10 grid grid-cols-3 items-end gap-6 max-[860px]:grid-cols-1"
      >
        <div
          v-for="(plan, i) in plans"
          :key="plan.name"
          class="flex min-w-0 flex-col"
        >
          <div
            class="relative z-[1] flex flex-col gap-3.5 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)]"
            :class="
              plan.top ? 'shadow-[8px_8px_0_var(--jv-ink)]' : 'shadow-brutal'
            "
          >
            <span
              class="inline-flex items-center self-start whitespace-nowrap rounded-full border-[1.5px] border-jv-ink px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink"
              :class="plan.top ? 'bg-jv-yellow' : 'bg-jv-white'"
            >
              {{ plan.tag }}
            </span>
            <h3
              class="font-stage-display text-[1.3rem] font-semibold leading-[1.08] tracking-[-0.01em] text-balance text-jv-ink"
            >
              {{ plan.name }}
            </h3>
            <p class="flex-1 text-jv-muted">{{ plan.text }}</p>
            <StageButton
              :to="plan.to"
              :href="plan.href"
              :variant="plan.top ? 'sun' : 'ghost'"
            >
              {{ plan.cta }}
            </StageButton>
          </div>
          <div
            class="stage-pillar mx-7 -mt-[3px] grid place-items-center overflow-hidden border-jv-ink font-stage-display text-[1.15rem] font-extrabold leading-none shadow-brutal max-[860px]:hidden"
            :class="[
              plan.fill,
              anim && !shown ? 'h-0 border-0' : 'border-[2.5px]',
            ]"
            :style="{
              height: anim && !shown ? undefined : `${plan.height}px`,
              transitionDelay: `${i * 0.1}s`,
            }"
            aria-hidden="true"
          >
            <b>{{ plan.verb }}</b>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, watch } from "vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageHeading from "@/components/landing/stage/StageHeading.vue";
import { useStageReveal } from "@/composables/useStage";
import { useStageCue } from "@/composables/useStageSound";

const plans = [
  {
    tag: "Free",
    name: "Try the demo",
    text: "Host a public quiz right now on app.jovvix.com. Up to 100 concurrent players.",
    cta: "Host a quiz",
    to: "/quizzes",
    height: 54,
    fill: "bg-jv-salmon",
    verb: "Try",
  },
  {
    tag: "Open source",
    name: "Self-host",
    text: "AGPL-3.0, Docker Compose, Postgres and Ory Kratos. Your data stays on your infrastructure.",
    cta: "View on GitHub",
    href: "https://github.com/Improwised/jovvix",
    height: 108,
    fill: "bg-jv-mint",
    verb: "Own",
  },
  {
    tag: "For teams",
    name: "Hosted for your team",
    text: "Placeholder for your paid offer: managed hosting, your branding, bigger rooms and support.",
    cta: "Contact Improwised",
    href: "https://www.improwised.com",
    height: 168,
    fill: "bg-jv-yellow",
    verb: "Scale",
    top: true,
  },
];

const stairs = ref(null);
const { anim, shown } = useStageReveal(stairs);
// The three pillars are heard rising, each a step higher: the gap is their transition-delay.
const cue = useStageCue();
watch(shown, (up) => {
  if (!up || !anim.value || !matchMedia("(min-width: 861px)").matches) return;
  plans.forEach((plan, i) =>
    cue("rise", { i, delay: i * 0.1, x: (i - 1) * 0.5 })
  );
});
</script>

<style scoped>
.stage-pillar {
  border-radius: 0 0 16px 16px / 0 0 12px 12px;
  transition: height 0.75s cubic-bezier(0.2, 1.25, 0.3, 1);
}
</style>
