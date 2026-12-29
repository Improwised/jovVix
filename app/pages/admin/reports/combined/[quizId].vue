<script setup>
import { format } from "date-fns";
import { Layers, Trophy } from "lucide-vue-next";
import StageButton from "~/components/landing/stage/StageButton.vue";
import StageEyebrow from "~/components/landing/stage/StageEyebrow.vue";
import ReportsListEmpty from "~/components/reports/ListEmpty.vue";
import Desk from "~/components/reports/desk/Desk.vue";
import RankRow from "~/components/reports/desk/RankRow.vue";
import RankSkeleton from "~/components/reports/desk/RankSkeleton.vue";
import SignIn from "~/components/reports/desk/SignIn.vue";
import {
  barDays,
  useReportChart,
  winnerColor,
} from "~/composables/reportChart";
import { useDeskRow } from "~/composables/reportsDesk";
import { combinedRows, overallAccuracy } from "~~/composables/combined_report";
import { decodeQuizTitle } from "~/composables/quizTitle";

definePageMeta({ layout: "stage", hideFooter: true, dockLeft: true });
useSeoMeta({
  title: "Combined Report - jovVix",
  robots: "noindex, nofollow",
});

const route = useRoute();
const { apiUrl } = useRuntimeConfig().public;
const sessionsQuery = computed(() => route.query.sessions || undefined);
const { data, error, pending } = await useFetch(
  () => `${apiUrl}/admin/reports/quizzes/${route.params.quizId}/combined`,
  {
    query: { sessions: sessionsQuery },
    credentials: "include",
    headers: useRequestHeaders(["cookie"]),
    /* the page opens at once and the board loads on it */
    lazy: true,
  }
);

const report = computed(() => data.value?.data);
const rows = computed(() => combinedRows(report.value));
const selectedCount = computed(
  () => report.value?.sessions.filter((s) => s.selected).length || 0
);
const stats = computed(() => [
  { label: "Participants", value: report.value?.participants ?? 0 },
  {
    label: "Sessions",
    value: `${selectedCount.value} of ${report.value?.sessions.length ?? 0}`,
  },
  { label: "Plays", value: report.value?.plays ?? 0 },
  {
    label: "Accuracy",
    value: `${overallAccuracy(report.value?.leaderboard)}%`,
  },
]);

// The checkboxes start from the sessions in the loaded report.
const checked = ref([]);
watch(
  report,
  (value) => {
    checked.value = (value?.sessions || [])
      .filter((s) => s.selected)
      .map((s) => s.id);
  },
  { immediate: true }
);

const selectAll = () => {
  checked.value = report.value.sessions.map((s) => s.id);
};
const clearAll = () => {
  checked.value = [];
};

const generate = () => {
  navigateTo({
    path: route.path,
    query: { ...route.query, sessions: checked.value.join(",") },
  });
};

const when = (time) => format(new Date(time), "dd-MMM-yyyy HH:mm");

/* The newest session comes first. A quiz can have dozens: only the first few are on the page until
   the rest are asked for. */
const FIRST_SESSIONS = 4;
const allSessions = ref(false);
const listed = computed(() => {
  const newest = (report.value?.sessions || [])
    .map((session, index) => ({ ...session, index }))
    .reverse();
  return allSessions.value || newest.length <= FIRST_SESSIONS + 1
    ? newest
    : newest.slice(0, FIRST_SESSIONS);
});

/* the ticks are the ones the report on the page was made from */
const upToDate = computed(() =>
  (report.value?.sessions || []).every(
    (s) => s.selected === checked.value.includes(s.id)
  )
);
const due = computed(() => checked.value.length > 1 && !upToDate.value);

/* ---- the chart: one bar for each session, grey when it is not ticked, and the cup on the best of
   the ticked ones ---- */
const { tell } = useReportChart("combined");
const row = useDeskRow(ref(null), (k) => tell("hover", k));
const chart = computed(() => {
  const sessions = report.value?.sessions;
  if (!sessions) return null;
  const picked = (s) => checked.value.includes(s.id),
    days = barDays(sessions.map((s) => new Date(s.activated_from)));
  let best = -1;
  sessions.forEach((s, k) => {
    if (picked(s) && (best < 0 || s.accuracy > sessions[best].accuracy))
      best = k;
  });
  return {
    mode: "chart",
    pack: true,
    cur: Math.max(best, 0),
    list: sessions.map((s, k) => ({
      key: s.id,
      sig: picked(s) ? "" : "off",
      off: !picked(s),
      value: s.accuracy == null ? null : Math.round(s.accuracy),
      day: days[k],
      color: picked(s) ? winnerColor(s.winner) : "",
      players: s.participants,
    })),
  };
});
onMounted(() =>
  watch(chart, (next) => tell("show", next), { immediate: true })
);
</script>

<template>
  <Desk
    place="combined"
    :title="report ? decodeQuizTitle(report.title) : 'Combined report'"
    :note="report ? 'Combined report' : ''"
    :back="{ to: '/admin/reports', label: 'Reports' }"
    :busy="pending && !!report"
  >
    <template v-if="report" #bar>
      <StageEyebrow class="self-center"
        ><Layers aria-hidden="true" />Combined leaderboard</StageEyebrow
      >
      <div class="cb-stats">
        <div v-for="stat in stats" :key="stat.label" class="cb-stat">
          <span class="k">{{ stat.label }}</span>
          <b class="rp-num">{{ stat.value }}</b>
        </div>
      </div>
    </template>

    <RankSkeleton v-if="pending && !report" label="Loading..." />
    <p v-else-if="error" role="alert" class="rpt-note">
      <template v-if="error.statusCode === 401"
        ><SignIn /> to see this combined report.</template
      >
      <template v-else>
        Could not load the combined report:
        {{ error.data?.data || error.data?.message || error.message }}
      </template>
    </p>

    <template v-if="report">
      <p class="rp-note cb-lede">
        Rank everyone who played this quiz in the sessions you choose. A player
        who joined more than one session is ranked by their best play.
      </p>
      <form
        class="cb-form"
        aria-label="Choose sessions"
        @submit.prevent="generate"
      >
        <div class="cb-fh">
          <div>
            <h2 id="cb-sessions">Sessions</h2>
            <span class="rp-note"
              >Choose at least two sessions, then generate the report.</span
            >
          </div>
          <div class="cb-all">
            <StageButton
              type="button"
              variant="ghost"
              size="sm"
              @click="selectAll"
              >Select all</StageButton
            >
            <StageButton
              type="button"
              variant="ghost"
              size="sm"
              @click="clearAll"
              >Clear all</StageButton
            >
          </div>
        </div>
        <div
          data-testid="session-list"
          class="cb-sess"
          role="group"
          aria-labelledby="cb-sessions"
          @pointerover="row.listeners.pointerover"
          @pointerleave="row.listeners.pointerleave"
          @focusin="row.listeners.focusin"
          @focusout="row.set(-1)"
        >
          <label
            v-for="session in listed"
            :key="session.id"
            class="cb-s"
            :class="{ on: checked.includes(session.id) }"
            :data-sheet="session.index"
          >
            <input v-model="checked" type="checkbox" :value="session.id" />
            <b>Session {{ session.index + 1 }}</b>
            <span class="rp-note"
              >{{ when(session.activated_from) }} ·
              {{ session.participants }} player{{
                session.participants === 1 ? "" : "s"
              }}</span
            >
          </label>
        </div>
        <StageButton
          v-if="listed.length < report.sessions.length"
          type="button"
          variant="ghost"
          size="sm"
          class="cb-more"
          @click="allSessions = true"
          >Show all {{ report.sessions.length }} sessions</StageButton
        >
        <StageButton
          type="submit"
          class="cb-gen"
          :class="{ due }"
          :disabled="checked.length < 2"
          ><Layers aria-hidden="true" />Generate combined report</StageButton
        >
      </form>

      <ol v-if="rows.length" class="rr-list" aria-label="Combined leaderboard">
        <RankRow
          v-for="(player, k) in rows"
          :key="player.username"
          :index="k"
          :rank="player.rank"
          :name="player.firstname || player.username"
          :score="player.score"
          :top="rows[0].score"
          :detail="player.detail"
        />
      </ol>
      <ReportsListEmpty v-else :icon="Trophy" title="No rankings yet" />
    </template>
  </Desk>
</template>
