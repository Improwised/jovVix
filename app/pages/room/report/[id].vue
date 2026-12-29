<script setup>
import Desk from "~/components/reports/desk/Desk.vue";
import DeskTabs from "~/components/reports/desk/Tabs.vue";
import { useReportChart, winnerColor } from "~/composables/reportChart";
import { roomCode, useDeskRow } from "~/composables/reportsDesk";

const route = useRoute();
const report = ref(null);
definePageMeta({ layout: "stage", hideFooter: true, dockLeft: true });
useSeoMeta({ title: "Room Report - jovVix", robots: "noindex, nofollow" });

const back = computed(() =>
  report.value?.is_host
    ? { to: "/admin/reports?type=rooms", label: "Reports" }
    : { to: `/room/${route.params.id}`, label: report.value ? "Room" : "Back" }
);
const title = computed(() =>
  report.value?.code ? `Room ${roomCode(report.value.code)}` : "Room report"
);
const tab = computed({
  get: () => (route.query.tab === "quizzes" ? "quizzes" : "standings"),
  set: (value) =>
    navigateTo({ path: route.path, query: { ...route.query, tab: value } }),
});

/* ---- the chart: one bar for each quiz, and the room's winner on the last one ---- */
const desk = ref(null);
const { tell } = useReportChart("room-report");
const row = useDeskRow(
  computed(() => desk.value?.list),
  (k) => tell("hover", k)
);
watch(tab, () => {
  if (desk.value?.list) desk.value.list.scrollTop = 0;
  row.set(-1);
});
const chart = computed(() => {
  if (!report.value) return null;
  const { quizzes, standings } = report.value,
    [first] = standings;
  return {
    mode: "chart",
    pack: true,
    cur: quizzes.length - 1,
    list: quizzes.map((quiz, k) => ({
      key: quiz.id,
      sig: `${quiz.accuracy}`,
      value: quiz.accuracy == null ? null : Math.round(quiz.accuracy),
      day: `Quiz ${k + 1}`,
      color: first?.score ? winnerColor(first.name || first.username) : "",
      players: standings.length,
    })),
  };
});
onMounted(() =>
  watch(chart, (next) => tell("show", next), { immediate: true })
);
</script>
<template>
  <Desk
    ref="desk"
    place="room-report"
    :title="title"
    :note="report ? 'Room report' : ''"
    :back="back"
    :listeners="row.listeners"
  >
    <template #bar>
      <DeskTabs
        v-model="tab"
        label="Room report"
        :tabs="[
          { value: 'standings', label: 'Overall standings' },
          { value: 'quizzes', label: 'Played quizzes' },
        ]"
      />
    </template>
    <RoomStandings
      :room-id="String(route.params.id)"
      :current="row.current.value"
      @report-loaded="report = $event"
    />
  </Desk>
</template>
