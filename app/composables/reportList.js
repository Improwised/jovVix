import { computed, ref, watch } from "vue";
import { decodeQuizTitle } from "@/composables/quizTitle";

/* The two lists of the reports page. Both answer the same questions, so the page does not care
   which one is open:
     reports   everything the filters leave, for the chart, in the list's order
     rows      those of them on this page of the list (REPORTS_PAGE each)
     total, waiting (nothing to show yet), busy (what is shown is about to change), error, retry() */

export const REPORTS_PAGE = 10; // what the API sends at a time

/* `kept`: the rows of an earlier visit, shown until the API has answered again */
export const useQuizReports = ({
  active,
  page,
  filter,
  order,
  orderBy,
  kept,
}) => {
  const { apiUrl } = useRuntimeConfig().public;
  const options = {
    lazy: true,
    watch: false,
    immediate: active.value,
    credentials: "include",
    headers: useRequestHeaders(["cookie"]),
  };
  const name = computed(() => filter.value.name),
    date = computed(() => filter.value.date),
    to = computed(() => filter.value.to);
  const list = useFetch(`${apiUrl}/admin/reports/list`, {
    ...options,
    query: { page, orderBy, order, name, date, to },
  });
  const chart = useFetch(`${apiUrl}/admin/reports/chart`, {
    ...options,
    query: { orderBy, order, name, date, to },
  });
  const answer = computed(() => list.data.value?.data);
  const rows = computed(() =>
    answer.value
      ? (answer.value.data || []).map((quiz) => ({
          ...quiz,
          name: decodeQuizTitle(quiz.title),
          started: quiz.activated_from?.Time,
          finished: quiz.activated_to?.Time,
        }))
      : kept?.rows || null
  );
  const reports = computed(() =>
    (chart.data.value?.data || []).map((r) => ({
      ...r,
      name: decodeQuizTitle(r.title),
    }))
  );
  watch(page, () => active.value && list.execute());
  watch([filter, order, orderBy, active], () => {
    if (!active.value) return;
    list.execute();
    chart.execute();
  });

  return {
    reports,
    rows,
    total: computed(() => answer.value?.count ?? kept?.total ?? 0),
    waiting: computed(() => !rows.value && !list.error.value),
    busy: computed(() => list.pending.value && !!rows.value),
    error: list.error,
    retry: () => {
      list.execute();
      if (!reports.value.length) chart.execute();
    },
  };
};

/* The rooms come all at once: they are filtered and sorted here. */
export const useRoomReports = ({ active, page, from, to, sort }) => {
  const { apiUrl } = useRuntimeConfig().public;
  const { data, error, status, execute } = useFetch(`${apiUrl}/room-reports`, {
    credentials: "include",
    headers: useRequestHeaders(["cookie"]),
    lazy: true,
    immediate: active.value,
  });
  watch(active, (open) => {
    if (open && status.value !== "pending") execute();
  });
  const valueOf = (room, key) => {
    // Open rooms have no finished time: they sort by when they started.
    if (key === "finished" && !room.finished) key = "started";
    return key === "started" || key === "finished"
      ? new Date(room[key]).getTime()
      : room[key];
  };
  const reports = computed(() => {
    const { key, dir } = sort.value,
      way = dir === "asc" ? 1 : -1;
    return (data.value?.data || [])
      .filter((room) => {
        const started = new Date(room.started);
        return (
          (!from.value || started >= from.value) &&
          (!to.value || started < to.value)
        );
      })
      .sort((a, b) => {
        const x = valueOf(a, key),
          y = valueOf(b, key);
        return (x < y ? -1 : x > y ? 1 : 0) * way;
      });
  });
  const waiting = computed(
    () => !data.value && (status.value === "idle" || status.value === "pending")
  );
  return {
    reports,
    rows: computed(() =>
      waiting.value
        ? null
        : reports.value.slice(
            (page.value - 1) * REPORTS_PAGE,
            page.value * REPORTS_PAGE
          )
    ),
    total: computed(() => reports.value.length),
    waiting,
    busy: ref(false),
    error,
    retry: () => execute(),
  };
};
