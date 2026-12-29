<script setup>
import { ChevronRight, ClipboardList, Trophy, Zap } from "lucide-vue-next";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import ReportsListEmpty from "@/components/reports/ListEmpty.vue";
import Accuracy from "@/components/reports/desk/Accuracy.vue";
import RankRow from "@/components/reports/desk/RankRow.vue";
import RankSkeleton from "@/components/reports/desk/RankSkeleton.vue";
import SignIn from "@/components/reports/desk/SignIn.vue";
import { reportDay } from "@/composables/reportsDesk";

const props = defineProps({
  roomId: { type: String, required: true },
  /* the quiz being read, whose bar is lifted on the stage */
  current: { type: Number, default: -1 },
});
const emit = defineEmits(["report-loaded"]);
const route = useRoute();
const showQuizzes = computed(() => route.query.tab === "quizzes");
const { apiUrl } = useRuntimeConfig().public;
const { data, error, status, refresh } = await useFetch(
  () => `${apiUrl}/rooms/${props.roomId}/report`,
  {
    credentials: "include",
    headers: useRequestHeaders(["cookie"]),
    /* the page opens at once and the board loads on it */
    lazy: true,
  }
);
const report = computed(() => data.value?.data);
watch(
  report,
  (value) => {
    if (value) emit("report-loaded", value);
  },
  { immediate: true }
);
const refreshOnFocus = () => {
  if (!report.value?.ended) refresh();
};
onMounted(() => window.addEventListener("focus", refreshOnFocus));
onBeforeUnmount(() => window.removeEventListener("focus", refreshOnFocus));

const stats = computed(() => [
  { label: "Quizzes played", value: report.value.quizzes.length },
  { label: "Total players", value: report.value.standings.length },
  { label: "Room status", value: report.value.ended ? "Ended" : "Open" },
]);
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const aboutQuiz = (quiz) => {
  const started = reportDay(quiz.started);
  return [
    count(quiz.players, "player"),
    count(quiz.questions, "question"),
    started && `started ${started.time}`,
  ]
    .filter(Boolean)
    .join(" · ");
};
/* the host opens a quiz's analysis; a player opens their own result, if they played */
const resultOf = (quiz) => {
  if (report.value.is_host)
    return `/admin/reports/${quiz.id}?room=${props.roomId}&title=${encodeURIComponent(quiz.title || "")}`;
  return quiz.participant
    ? `/join/${encodeURIComponent(report.value.username)}/scoreboard?user_played_quiz=${quiz.participant}&view=quiz`
    : "";
};
</script>
<template>
  <section aria-label="Room results">
    <RankSkeleton
      v-if="!report && status === 'pending'"
      label="Loading room results…"
    />
    <p v-else-if="error" role="alert" class="rpt-note">
      <template v-if="error.statusCode === 401"
        ><SignIn /> to see this room's results.</template
      >
      <template v-else>
        Could not load room results.
        <button type="button" @click="refresh()">Try again</button>
      </template>
    </p>
    <template v-else-if="report">
      <div class="rr-recap">
        <div>
          <StageEyebrow><Zap aria-hidden="true" />Room recap</StageEyebrow>
          <h2>
            {{
              report.ended
                ? "The final scores are in."
                : "The competition continues."
            }}
          </h2>
          <p>
            {{
              report.ended
                ? "Review the final standings or revisit a completed quiz."
                : "Scores update after each quiz. Choose Played quizzes to revisit individual results."
            }}
          </p>
        </div>
        <div class="rr-stats">
          <div v-for="stat in stats" :key="stat.label" class="rp-stat">
            <span class="k">{{ stat.label }}</span>
            <b class="rp-num">{{ stat.value }}</b>
          </div>
        </div>
      </div>

      <template v-if="!showQuizzes">
        <template v-if="report.standings.length">
          <div class="rr-sub">
            <h3 class="rp-k">
              {{ report.ended ? "Final room standings" : "Overall standings" }}
            </h3>
            <span class="rp-note">Combined points from completed quizzes</span>
          </div>
          <ol class="rr-list">
            <RankRow
              v-for="(player, k) in report.standings"
              :key="player.username"
              :index="k"
              :rank="player.rank"
              :name="player.name || player.username"
              :score="player.score"
              :top="report.standings[0].score"
              :you="!report.is_host && player.username === report.username"
            />
          </ol>
        </template>
        <ReportsListEmpty
          v-else
          :icon="Trophy"
          :title="
            report.ended
              ? 'No player scores were recorded in this room.'
              : 'Overall scores will appear after a quiz finishes.'
          "
        />
        <p
          v-if="report.quizzes.some((q) => !q.participant) && !report.is_host"
          class="rp-note rr-foot"
        >
          Missed quizzes count as zero in your overall score.
        </p>
      </template>

      <ReportsListEmpty
        v-else-if="!report.quizzes.length"
        :icon="ClipboardList"
        title="No quiz has finished in this room yet."
        description="Completed quizzes will appear here."
      />
      <template v-else>
        <div class="rr-sub">
          <h3 class="rp-k">Played quizzes</h3>
          <span class="rp-note"
            >Missed quizzes add zero points to a player's total.</span
          >
        </div>
        <ol class="rr-list">
          <li
            v-for="(quiz, k) in report.quizzes"
            :key="quiz.id"
            class="rpt-r rr-quiz"
            :class="{ cur: k === current, off: !resultOf(quiz) }"
            :data-sheet="k"
            :style="{ '--i': Math.min(k, 9) }"
          >
            <span class="rr-no" aria-hidden="true">{{ k + 1 }}</span>
            <div class="rpt-name">
              <b>{{ quiz.title }}</b>
              <span class="rp-note">{{ aboutQuiz(quiz) }}</span>
            </div>
            <Accuracy :percent="quiz.accuracy ?? NaN" />
            <NuxtLink
              v-if="resultOf(quiz)"
              :to="resultOf(quiz)"
              class="rpt-link"
              :aria-label="`${report.is_host ? 'View analysis' : 'View results'}: ${quiz.title}`"
              ><span class="rr-go"
                >{{ report.is_host ? "View analysis" : "View results"
                }}<ChevronRight aria-hidden="true" /></span
            ></NuxtLink>
            <span v-else class="rp-note">Did not participate</span>
          </li>
        </ol>
      </template>
    </template>
  </section>
</template>
