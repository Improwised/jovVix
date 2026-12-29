<template>
  <div>
    <AnalysisShow
      heading="Quiz analysis"
      :title="reportTitle"
      :questions="questions"
      :players="players"
    >
      <template #screen="{ go }">
        <AnalysisRecap
          :message="overallMessage"
          :recap="recap"
          :questions="questions"
          @go="go"
        />
      </template>
      <template #question="{ question, picked, listed }">
        <AnalysisQuestion
          :question="question"
          :total="questions.length"
          :players="players"
          :picked="picked"
          :listed="listed"
          :note="playersNote"
        />
      </template>
      <template #people="{ selected, lit, select, go }">
        <AnalysisPlayers
          :questions="questions"
          :players="players"
          :selected="selected"
          :lit="lit"
          :note="playersNote"
          @select="select"
          @go="go"
        />
      </template>

      <template #id>
        <StageButton :to="back.to" variant="ghost" size="sm" class="an-back">
          <ArrowLeft aria-hidden="true" /><span>{{ back.label }}</span>
        </StageButton>
        <span class="pq-who">
          <b>{{ reportTitle || "Quiz report" }}</b>
          <span v-if="questions.length" class="pq-note"
            >{{ roomLabel }}{{ recap.players }}
            {{ recap.players === 1 ? "player" : "players" }}</span
          >
        </span>
      </template>
      <template #right>
        <span v-if="downloadNote" class="pq-note" role="status">{{
          downloadNote
        }}</span>
        <StageButton
          type="button"
          size="sm"
          class="an-pdf"
          title="Download PDF Report"
          aria-label="Download PDF Report"
          :disabled="!canDownload || pdfBusy"
          :aria-busy="pdfBusy"
          @click="downloadPdf"
        >
          <LoaderCircle
            v-if="pdfBusy"
            class="animate-spin"
            aria-hidden="true"
          />
          <Download v-else aria-hidden="true" />
          <span>{{ pdfBusy ? "Preparing PDF…" : "Download PDF" }}</span>
        </StageButton>
      </template>
    </AnalysisShow>

    <AnalysisWait v-if="!questions.length" v-bind="waiting" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { ArrowLeft, Download, LoaderCircle } from "lucide-vue-next";
import { usePush } from "notivue";
import AnalysisShow from "@/components/reports/analysis/Show.vue";
import AnalysisWait from "@/components/reports/analysis/Wait.vue";
import AnalysisRecap from "@/components/reports/analysis/Recap.vue";
import AnalysisQuestion from "@/components/reports/analysis/Question.vue";
import AnalysisPlayers from "@/components/reports/analysis/Players.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

// Plain helper instead of lodash: lodash was never a declared dependency.
const groupBy = (items, key) =>
  (items || []).reduce((acc, item) => {
    const k = item[key];
    if (!Object.prototype.hasOwnProperty.call(acc, k)) acc[k] = [];
    acc[k].push(item);
    return acc;
  }, {});

definePageMeta({
  layout: "stage",
  stageImmersive: true,
});

useSeoMeta({
  title: "Report Details - jovVix",
  description:
    "Explore detailed participant scores and question analytics for a jovVix quiz.",
  robots: "noindex, nofollow",
});

const {
  app,
  public: { apiUrl },
} = useRuntimeConfig();
const headers = useRequestHeaders(["cookie"]);
const route = useRoute();
const activeQuizId = computed(() => route.params.id);

const {
  data: quizAnalysis,
  error: quizAnalysisError,
  pending: quizAnalysisPending,
} = useFetch(`${apiUrl}/admin/reports/${activeQuizId.value}/analysis`, {
  transform: (quizAnalysis) => {
    quizAnalysis.data?.map((quiz) => {
      quiz.answersByUser = quiz.selected_answers;
      quiz.userParticipants = Object.keys(quiz.selected_answers).length;
      quiz.skippedParticipants = 0;
      const result = {};

      for (const [user, answer] of Object.entries(quiz.selected_answers)) {
        if (answer == null || (Array.isArray(answer) && !answer.length)) {
          quiz.skippedParticipants++;
          continue;
        }
        if (!result[answer]) {
          result[answer] = [];
        }
        result[answer].push(user);
      }

      quiz.selected_answers = result;
      quiz.correctPercentage =
        (quiz.correct_answer.reduce(
          (sum, correct_answer) =>
            (sum += quiz.selected_answers[correct_answer]?.length || 0),
          0
        ) /
          quiz.userParticipants) *
        100;

      return quiz;
    });
    return quizAnalysis;
  },
  credentials: "include",
  headers: headers,
});
useSessionExpiredRedirect(quizAnalysisError);

/* The report as the page draws it. (The list the API sent, grouped above, is what the PDF is
   built from.) */
const questions = computed(() => analysisQuestions(quizAnalysis.value?.data));
const recap = computed(() => analysisRecap(questions.value));
const players = computed(() =>
  analysisPlayers(questions.value, analysisJson.value, ranks.value?.data)
);
const back = computed(() =>
  typeof route.query.room === "string" &&
  /^[0-9a-f-]{36}$/i.test(route.query.room)
    ? {
        to: `/room/report/${route.query.room}?tab=quizzes`,
        label: "Room report",
      }
    : { to: "/admin/reports", label: "Reports" }
);
const roomLabel = computed(() => {
  const code = quizAnalysis.value?.data?.[0]?.room_code;
  return code ? `Room ${roomCode(code)} · ` : "";
});
const waiting = computed(() =>
  quizAnalysisPending.value
    ? {
        busy: true,
        title: "Loading the report…",
        text: "Setting the stage for this quiz.",
      }
    : quizAnalysisError.value
      ? {
          failed: true,
          title: "This report could not be loaded",
          text:
            quizAnalysisError.value?.data?.message ||
            quizAnalysisError.value?.message ||
            "Please try again in a moment.",
        }
      : {
          title: "Nothing to show yet",
          text: "No questions found for this quiz.",
        }
);
const playersNote = computed(() =>
  quizUserAnalysispending.value
    ? "Loading the players…"
    : fetchError.value
      ? "The players' answers could not be loaded. Reload the page to try again."
      : ""
);

const messageForScore = (score) => {
  if (score === null) return "No graded results.";
  if (score >= 80) return "An easy round for this crowd.";
  if (score >= 60) return "A fair challenge.";
  return "A tough round.";
};

const overallMessage = computed(() => messageForScore(recap.value.score));

// correctCountFor and incorrectCountFor come from composables/report_pdf.js.

// PDF download (GitHub #38): the questions and participants this page loaded.
const push = usePush();
const pdfBusy = ref(false);
const reportTitle = computed(() =>
  typeof route.query.title === "string" ? route.query.title : ""
);
const canDownload = computed(
  () =>
    !quizAnalysisPending.value &&
    !quizUserAnalysispending.value &&
    !!quizAnalysis.value?.data?.length
);
const downloadNote = computed(() => {
  // The page already shows a load error (for example 403); the button stays disabled.
  if (
    quizAnalysisPending.value ||
    quizUserAnalysispending.value ||
    quizAnalysisError.value
  )
    return "";
  return quizAnalysis.value?.data?.length
    ? ""
    : "No report data to download yet.";
});

const participantRows = () =>
  rankData.value.map((username) => {
    const rows = userJson.value[username] || [];
    const stats = questionsAnalysis(rows);
    const skippedSurveys =
      stats.totalSurveyQuestions - stats.attemptedSurveyQuestions;
    return {
      name: rows.find((r) => r.firstname)?.firstname || username,
      rank: stats.rank,
      score: rows.find((r) => r.rank)?.total_score ?? stats.totalScore,
      correct: stats.correctAnwers,
      incorrect: stats.wrongAnwers,
      skipped: stats.unAttemptedQuestions - skippedSurveys,
      totalSurveyQuestions: stats.totalSurveyQuestions,
      attemptedSurveyQuestions: stats.attemptedSurveyQuestions,
    };
  });

const downloadPdf = async () => {
  if (!canDownload.value || pdfBusy.value) return;
  pdfBusy.value = true;
  try {
    const accuracy = recap.value.score;
    const doc = await buildReportPdf({
      title: reportTitle.value,
      logoUrl: `${app.baseURL.replace(/\/$/, "")}/images/jovvix-logo.png`,
      recap: {
        message: messageForScore(accuracy),
        accuracy,
        players: recap.value.players,
        avgAnswerTime: recap.value.avgTime,
      },
      questions: quizAnalysis.value.data,
      participants: participantRows(),
    });
    doc.save(reportPdfFileName(reportTitle.value));
  } catch (error) {
    console.error("Failed to build the report PDF", error);
    push.error("Could not create the PDF. Please try again.");
  } finally {
    pdfBusy.value = false;
  }
};

// Who played and what they answered
const analysisJson = ref([]);
const userJson = ref({});
const rankData = ref([]);
const ranks = ref();
const quizUserAnalysispending = ref(false);
const fetchError = ref("");

const getAnalysisJson = async () => {
  try {
    quizUserAnalysispending.value = true;
    const response = await fetch(
      `${apiUrl}/analytics_board/admin?active_quiz_id=${activeQuizId.value}`,
      {
        method: "GET",
        headers: headers.value,
        mode: "cors",
        credentials: "include",
      }
    );

    const ranksResponse = await fetch(
      `${apiUrl}/final_score/admin?active_quiz_id=${activeQuizId.value}`,
      {
        method: "GET",
        headers: headers.value,
        mode: "cors",
        credentials: "include",
      }
    );

    const result = await response.json();
    const ranksResult = await ranksResponse.json();

    if (response.ok && ranksResponse.ok) {
      ranks.value = ranksResult;
      analysisJson.value = result.data || [];

      userJson.value = groupBy(analysisJson.value, "username");

      ranks.value?.data?.forEach((data) => {
        rankData.value.push(data.username);
        let key = data.username;

        if (userJson.value.hasOwnProperty(key)) {
          let totalScore = data.score;

          userJson.value[key].push({
            rank: data.rank,
            total_score: totalScore,
            response_time: data.response_time,
            avatar: data.img_key,
          });
        } else {
          console.error(`Key '${key}' not found in userJson.value.`);
        }
      });
    } else {
      fetchError.value = "failed";
      console.error(result);
    }

    quizUserAnalysispending.value = false;
  } catch (error) {
    quizUserAnalysispending.value = false;
    fetchError.value = error;
    console.error("Failed to fetch data", error);
  }
};

onMounted(() => {
  getAnalysisJson();
});
</script>
