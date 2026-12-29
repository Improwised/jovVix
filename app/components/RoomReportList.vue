<script setup>
import { ChevronRight } from "lucide-vue-next";
import ReportsListEmpty from "@/components/reports/ListEmpty.vue";
import ReportsListSkeleton from "@/components/reports/ListSkeleton.vue";
import SortHead from "@/components/reports/desk/SortHead.vue";
import When from "@/components/reports/desk/When.vue";

const props = defineProps({
  date: { type: String, default: "" },
  columns: { type: Array, required: true },
  sort: { type: Object, required: true },
  /* the row being read */
  current: { type: Number, default: -1 },
});
/* `rooms`: what is on the page now, for the desk and the footer (null while there is nothing) */
const emit = defineEmits(["sort", "rooms"]);
const { apiUrl } = useRuntimeConfig().public;
const { data, error, status, refresh } = useFetch(`${apiUrl}/room-reports`, {
  credentials: "include",
  headers: useRequestHeaders(["cookie"]),
  lazy: true,
});
const waiting = computed(
  () => status.value === "idle" || status.value === "pending"
);
const rooms = computed(() => {
  const after = props.date ? new Date(props.date).getTime() : null,
    { key, dir } = props.sort;
  const valueOf = (room) => {
    if (key === "started" || key === "finished") {
      // Open rooms have no finished time: they sort by when they started.
      const time = room[key] || (key === "finished" ? room.started : null);
      return time ? new Date(time).getTime() : 0;
    }
    return room[key];
  };
  return (data.value?.data || [])
    .filter(
      (room) => after === null || new Date(room.started).getTime() >= after
    )
    .sort((a, b) => {
      const x = valueOf(a),
        y = valueOf(b);
      return (x < y ? -1 : x > y ? 1 : 0) * (dir === "asc" ? 1 : -1);
    });
});
watch(
  [rooms, waiting],
  () => emit("rooms", waiting.value || error.value ? null : rooms.value),
  { immediate: true }
);
/* six digits read as two threes, as on every ticket and board */
const codeOf = (code) => String(code).replace(/^(\d{3})(\d{3})$/, "$1 $2");
</script>
<template>
  <section aria-label="Room reports">
    <ReportsListSkeleton
      v-if="waiting"
      label="Loading room reports…"
      kind="r"
    />
    <p v-else-if="error" role="alert" class="rpt-note">
      Unable to load room reports.
      <button type="button" @click="refresh()">Try again</button>
    </p>
    <template v-else>
      <SortHead
        v-if="rooms.length"
        class="r"
        :columns="columns"
        :sort="sort"
        @sort="$emit('sort', $event)"
      />
      <ReportsListEmpty
        v-else
        :title="
          props.date
            ? 'No rooms match the selected date'
            : 'No room reports yet'
        "
        :description="
          props.date
            ? 'Choose an earlier date or clear the date filter.'
            : 'Reports appear here after you host a quiz in a room.'
        "
      />
      <div
        v-for="(room, k) in rooms"
        :key="room.id"
        class="rpt-r rpt-grid r"
        :class="{ cur: k === current }"
        :data-sheet="k"
        :style="{ '--i': Math.min(k, 9) }"
      >
        <div class="rpt-name">
          <NuxtLink :to="`/room/report/${room.id}`" class="rpt-link"
            ><b>Room {{ codeOf(room.code) }}</b></NuxtLink
          >
        </div>
        <span class="rp-num ctr" data-l="Participants">{{
          room.participants ?? "—"
        }}</span>
        <When :value="room.started" label="Started at" />
        <When :value="room.finished" label="Ended at" none="Not ended" />
        <span class="rp-num ctr" data-l="Completed quizzes">{{
          room.rounds
        }}</span>
        <span class="ctr flex" data-l="Status"
          ><span class="rp-chip" :class="{ mint: !room.ended }">{{
            room.ended ? "Ended" : "Open"
          }}</span></span
        >
        <span class="rpt-go"><ChevronRight aria-hidden="true" /></span>
      </div>
    </template>
  </section>
</template>
