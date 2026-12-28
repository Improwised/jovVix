<template>
  <section
    data-stage-section
    aria-labelledby="home-hero-title"
    class="relative flex min-h-screen items-center pb-[6vh] pt-[120px] before:pointer-events-none before:absolute before:inset-0 before:bg-[linear-gradient(90deg,rgba(253,251,247,.9),rgba(253,251,247,.55)_30%,transparent_44%)] before:content-[''] max-[860px]:items-start max-[860px]:before:bg-[linear-gradient(180deg,rgba(253,251,247,.94)_35%,transparent_72%)]"
  >
    <div class="relative stage-wrap">
      <div class="flex w-[min(clamp(540px,40vw,640px),100%)] flex-col gap-5">
        <slot name="welcome" />
        <StageEyebrow>Open-source live quizzing</StageEyebrow>
        <h1
          id="home-hero-title"
          class="font-stage-display text-[clamp(1.9rem,4.6vw,3.9rem)] font-extrabold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
        >
          Turn any room into a
          <span class="stage-sun">game show.</span>
        </h1>
        <p class="max-w-[46ch] text-[clamp(1rem,1.5vw,1.2rem)] text-jv-muted">
          Everyone plays on their phone. Pick a ready-made quiz and host it now.
          No account needed.
        </p>

        <div class="flex flex-wrap items-center gap-3">
          <StageButton to="/quizzes">Host a live quiz</StageButton>
          <form
            novalidate
            class="inline-flex items-center gap-2.5 rounded-2xl border-[2.5px] border-jv-ink bg-jv-yellow p-2 shadow-brutal"
            :class="{ 'stage-shake': shaking }"
            @submit.prevent="submit"
            @animationend="shaking = false"
          >
            <StageCodeInput
              ref="input"
              v-model="code"
              :bad="bad"
              describedby="home-hero-join-error"
            />
            <StageButton variant="coral" size="sm" type="submit">
              Join game
            </StageButton>
          </form>
        </div>

        <p
          id="home-hero-join-error"
          role="status"
          aria-live="polite"
          class="-mb-2 -mt-2.5 min-h-[1.3em] text-[.86rem] font-bold text-jv-accent-red"
        >
          {{ error }}
        </p>

        <div class="flex flex-wrap items-center gap-3">
          <span :class="chip">Demo instance: up to 100 players at once</span>
          <a
            href="https://jovvix.com/docs/deployment-guide/"
            data-stage-ui
            :class="[chip, 'no-underline']"
          >
            Deploy your own for full control
          </a>
        </div>
      </div>
    </div>

    <div
      class="stage-cue absolute bottom-[22px] left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-[.7rem] font-bold uppercase leading-none tracking-[.2em] text-jv-muted max-[860px]:hidden"
      aria-hidden="true"
    >
      Scroll the show
    </div>
  </section>
</template>

<script setup>
import { ref, watch } from "vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageCodeInput from "@/components/landing/stage/StageCodeInput.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import { playCodeChange, useStageCue } from "@/composables/useStageSound";

const chip =
  "inline-flex items-center gap-[.45em] whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-white px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink";

const input = ref(null);
const code = ref("");
const error = ref("");
const bad = ref(false);
const shaking = ref(false);

// Each digit is a note, a step higher than the last; one taken back steps down.
const cue = useStageCue();
watch(code, (value, before) => {
  playCodeChange(cue, value, before);
  if (value.length === 6 || !value.length) {
    bad.value = false;
    error.value = "";
  }
});

// An incomplete code shakes the bar instead of leaving the page.
const submit = () => {
  const value = code.value;
  if (value.length < 6) {
    const left = 6 - value.length;
    error.value = value.length
      ? `${left} more digit${left === 1 ? "" : "s"} to go.`
      : "Type the 6-digit code from the host's screen.";
    bad.value = true;
    shaking.value = true;
    cue("nope");
    input.value?.focus();
    return;
  }
  navigateTo({ path: "/join", query: { code: value } });
};
</script>

<style scoped>
/* Yellow is a fill in this theme, never a text colour: a felt-tip highlighter. */
.stage-sun {
  padding: 0 0.18em;
  margin: 0 -0.18em;
  border-radius: 4px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  background-image: linear-gradient(
    104deg,
    rgba(253, 224, 71, 0) 0.9%,
    rgb(253, 224, 71) 2.4%,
    rgba(253, 224, 71, 0.55) 5.8%,
    rgba(253, 224, 71, 0.3) 93%,
    rgba(253, 224, 71, 0.7) 96%,
    rgba(253, 224, 71, 0) 98%
  );
}

.stage-shake {
  animation: stage-shake 0.4s;
}

.stage-cue::after {
  content: "";
  width: 2px;
  height: 34px;
  background: linear-gradient(var(--jv-ink), transparent);
  animation: stage-cue 1.8s infinite;
}

@keyframes stage-shake {
  25% {
    translate: -6px 0;
  }
  50% {
    translate: 6px 0;
  }
  75% {
    translate: -3px 0;
  }
}

@keyframes stage-cue {
  0% {
    transform: scaleY(0);
    transform-origin: top;
  }
  60% {
    transform: scaleY(1);
    transform-origin: top;
  }
  100% {
    transform: scaleY(1);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage-shake,
  .stage-cue::after {
    animation-duration: 0.01ms;
  }
}
</style>
