<template>
  <div>
    <AnalysisShow
      heading="Quiz results"
      :questions="results.questions"
      :players="[results.me]"
      :mine="results.me"
    >
      <template #screen="{ go }">
        <MySummary :me="results.me" :questions="results.questions" @go="go" />
      </template>
      <template #question="{ question, listed }">
        <MyAnswer
          :question="question"
          :total="results.questions.length"
          :pick="results.me.picks[question.no - 1]"
          :listed="listed"
        />
      </template>
      <template #id>
        <StageButton to="/admin" variant="ghost" size="sm" class="an-back">
          <ArrowLeft aria-hidden="true" /><span>Dashboard</span>
        </StageButton>
      </template>
      <template v-if="results.questions.length" #right>
        <span class="pq-score pq-num">{{
          `${results.me.score.toLocaleString()} pts`
        }}</span>
      </template>
    </AnalysisShow>
    <AnalysisWait v-if="!results.questions.length" v-bind="waiting" />
  </div>
</template>

<script setup>
import { ArrowLeft } from "lucide-vue-next";
import AnalysisShow from "@/components/reports/analysis/Show.vue";
import AnalysisWait from "@/components/reports/analysis/Wait.vue";
import MySummary from "@/components/reports/analysis/MySummary.vue";
import MyAnswer from "@/components/reports/analysis/MyAnswer.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

definePageMeta({
  layout: "stage",
  stageImmersive: true,
});

useSeoMeta({
  title: "Quiz Results - jovVix",
  description:
    "Review detailed results and analytics for a completed quiz session on jovVix.",
  robots: "noindex, nofollow",
});

const headers = useRequestHeaders(["cookie"]);
const url = useRuntimeConfig().public;
const route = useRoute();

const {
  data: quizList,
  pending: quizPending,
  error: quizError,
} = useFetch(
  `${url.apiUrl}/user_played_quizes/${route.params.played_quiz_id}`,
  {
    method: "GET",
    headers: headers,
    mode: "cors",
    credentials: "include",
  }
);

const results = computed(() => myAnalysis(quizList.value?.data));
const waiting = computed(() =>
  quizPending.value
    ? {
        busy: true,
        title: "Loading quiz results…",
        text: "Setting the stage for your answers.",
      }
    : quizError.value
      ? {
          failed: true,
          title: "These results could not be loaded",
          text: quizError.value.data?.data || "Unable to load results",
        }
      : { title: "Nothing to show yet", text: "No question data" }
);
</script>
