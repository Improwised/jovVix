<template>
  <section data-stage-section class="py-[9vh]">
    <div class="stage-wrap">
      <div
        class="mb-[30px] flex flex-wrap items-center justify-between gap-3.5"
      >
        <StageHeading
          eyebrow="Trending quizzes"
          title="Ready to host in one tap."
        />
        <StageButton to="/quizzes">See all quizzes</StageButton>
      </div>

      <p
        v-if="error || !quizzes.length"
        class="rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)] text-jv-muted shadow-brutal"
      >
        {{
          error
            ? "Trending quizzes could not be loaded."
            : "No trending quizzes yet."
        }}
      </p>
      <!-- The four cards are dealt onto the empty stage floor. -->
      <div
        v-else
        ref="grid"
        class="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-[18px]"
        :class="{ 'stage-deal': anim, 'stage-deal-in': anim && shown }"
      >
        <StageQuizCard
          v-for="quiz in quizzes"
          :key="quiz.id"
          :title="quiz.title"
          :category="categoryOf(quiz)"
          :color="colorOf(quiz)"
          :questions="quiz.total_questions || 0"
          :image="quiz.has_cover_image ? coverUrl(quiz) : ''"
          :starting="startingQuizId === quiz.id"
          :busy="!!startingQuizId"
          @play-solo="startQuiz(quiz, true)"
          @host-live="startQuiz(quiz)"
        />
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageHeading from "@/components/landing/stage/StageHeading.vue";
import StageQuizCard from "@/components/landing/stage/StageQuizCard.vue";
import { nullableString } from "@/composables/cover_image";
import { usePublicQuizStart } from "@/composables/public_quiz_start";
import { useQuizCover } from "@/composables/quiz_cover";
import { useStageReveal } from "@/composables/useStage";
import { useStageCue } from "@/composables/useStageSound";
import { stageData } from "@/lib/stage/data";

const { apiUrl } = useRuntimeConfig().public;
const { data, error } = await useFetch(`${apiUrl}/quizzes/public`, {
  method: "GET",
  credentials: "include",
  query: { sort: "trending" },
});

const quizzes = computed(() => (data.value?.data || []).slice(0, 4));

const { coverUrl } = useQuizCover();
const { startingQuizId, startQuiz } = usePublicQuizStart();

const categoryOf = (quiz) => nullableString(quiz.category_name) || "Other";
const colorOf = (quiz) =>
  stageData.catColor[categoryOf(quiz)] || stageData.catColor.Other;

const grid = ref(null);
const { anim, shown } = useStageReveal(grid);
// Each card is heard as it is dealt: the gap is the animation-delay step in the styles below.
const cue = useStageCue();
watch(shown, (dealt) => {
  if (dealt && anim.value) cue("deal", { n: quizzes.value.length, gap: 0.09 });
});
</script>

<style scoped>
.stage-deal > * {
  opacity: 0;
}

.stage-deal-in > * {
  opacity: 1;
  animation: stage-deal 0.62s cubic-bezier(0.2, 1.15, 0.3, 1) backwards;
}

.stage-deal-in > *:nth-child(2) {
  animation-delay: 0.09s;
}

.stage-deal-in > *:nth-child(3) {
  animation-delay: 0.18s;
}

.stage-deal-in > *:nth-child(4) {
  animation-delay: 0.27s;
}

@keyframes stage-deal {
  from {
    opacity: 0;
    transform: translate(-60px, -140px) rotate(-16deg) rotateX(55deg)
      scale(0.78);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
