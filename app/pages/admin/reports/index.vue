<template>
  <!-- An ordinary page: the bar chart stands on the stage and stays in view, the list scrolls
       under it. -->
  <div ref="root" class="rp rl">
    <div ref="top" class="rl-top">
      <h1>Reports</h1>
      <dl v-if="stats" class="rl-stats">
        <div v-for="stat in stats" :key="stat.label">
          <dt>{{ stat.label }}</dt>
          <dd>{{ stat.value }}</dd>
        </div>
      </dl>
      <p class="rl-hint">{{ hint }}</p>
    </div>

    <!-- The periods as buttons: for the keyboard, and in sight where there is no 3D chart. -->
    <nav v-if="chart.unit !== 'show'" class="rl-periods" aria-label="Periods">
      <button
        v-for="(period, k) in chart.bars"
        :key="period.key"
        type="button"
        :style="{ '--c': toneOf(period.value) }"
        @focus="tell('hover', k)"
        @blur="tell('hover', -1)"
        @click="pressBar(k)"
      >
        {{ period.name }}
        <small
          >{{ period.count
          }}<template v-if="period.value != null"
            >, {{ period.value }}% correct</template
          ></small
        >
      </button>
    </nav>
    <StageButton
      v-for="side in ['left', 'right']"
      v-show="ends[side]"
      :key="side"
      variant="ghost"
      class="rl-pan"
      :style="pans[side]"
      :aria-label="`${ends[side]} more ${chart.unit === 'show' ? 'bar' : chart.unit}s this way`"
      @click="pan(side === 'left' ? -1 : 1)"
      ><component
        :is="side === 'left' ? ArrowLeft : ArrowRight"
        aria-hidden="true"
    /></StageButton>

    <section ref="card" class="rl-card" aria-label="All reports">
      <div ref="bar" class="rl-bar">
        <div class="rl-tools">
          <DeskTabs
            v-model="reportType"
            label="Report type"
            :tabs="[
              { value: 'quizzes', label: 'Quiz reports' },
              { value: 'rooms', label: 'Room reports' },
            ]"
          />
          <nav v-if="path.length" class="rl-path" aria-label="Period">
            <button type="button" @click="goToPeriod([])">
              <ArrowLeft aria-hidden="true" />All reports
            </button>
            <template v-for="(period, k) in path" :key="period.key">
              <button
                v-if="k < path.length - 1"
                type="button"
                @click="goToPeriod(path.slice(0, k + 1))"
              >
                <ArrowLeft aria-hidden="true" />{{ period.name }}
              </button>
              <b v-else aria-current="true">{{ period.name }}</b>
            </template>
          </nav>
          <div class="rpt-filters">
            <DateFilter
              :model-value="isQuizzes ? date : roomDate"
              :label="`Filter ${isQuizzes ? 'quizzes' : 'rooms'} by start date`"
              @update:model-value="setDate"
            />
            <label v-if="isQuizzes" class="rpt-f rpt-s">
              <Search aria-hidden="true" />
              <input
                ref="search"
                v-model="nameInput"
                type="search"
                aria-label="Search quiz"
                placeholder="Search quiz"
                autocomplete="off"
              />
            </label>
            <SortMenu :columns="columns" :sort="sort" @sort="sortBy" />
          </div>
        </div>
        <div class="rl-cols rl-g" :class="isQuizzes ? 'q' : 'r'">
          <button
            v-for="column in columns"
            :key="column.key"
            type="button"
            :class="{ ctr: column.center }"
            :aria-label="`Sort by ${column.label}`"
            :aria-pressed="column.key === sort.key"
            @click="sortBy(column.key)"
          >
            {{ column.label }}
            <ChevronsUpDown v-if="column.key !== sort.key" aria-hidden="true" />
            <ChevronUp v-else-if="sort.dir === 'asc'" aria-label="ascending" />
            <ChevronDown v-else aria-label="descending" />
          </button>
          <span></span>
        </div>
      </div>

      <div
        ref="listEl"
        class="rl-list"
        :aria-busy="list.busy.value || undefined"
        @pointermove="overRow"
        @pointerleave="over = null"
        @focusin="focusRow"
      >
        <p v-if="failed" role="alert" class="rpt-note">
          {{
            isQuizzes
              ? "Unable to load quiz reports."
              : "Unable to load room reports."
          }}
          <button type="button" @click="list.retry()">Try again</button>
        </p>
        <ReportsListSkeleton
          v-else-if="!rows"
          :label="`Loading ${isQuizzes ? 'quiz' : 'room'} reports…`"
          :kind="isQuizzes ? 'q' : 'r'"
        />
        <ReportsListEmpty v-else-if="!rows.length" v-bind="emptyState" />
        <template v-for="(report, k) in rows" v-else :key="report.id">
          <h2 v-if="sectionAt(from0 + k)" class="rl-sec">
            <b>{{ sectionAt(from0 + k).name }}</b>
            <span
              >{{ sectionAt(from0 + k).count
              }}<template v-if="sectionAt(from0 + k).value != null">
                · {{ sectionAt(from0 + k).value }}% correct</template
              ></span
            >
          </h2>
          <ReportRow
            :data-row="from0 + k"
            :report="report"
            :quiz="isQuizzes"
            :name="nameOf(report)"
            :href="hrefOf(report)"
            :current="from0 + k === current"
            @open="openReport(report)"
            @combine="leaveTo(`/admin/reports/combined/${report.quiz_id}`)"
          />
        </template>
        <div v-if="!failed && rows && total" class="rpt-foot">
          <span v-if="rows.length" class="rp-note" role="status"
            >Showing {{ (from0 + 1).toLocaleString() }} to
            {{ (from0 + rows.length).toLocaleString() }} of
            {{ total.toLocaleString() }}</span
          >
          <DeskPager v-if="pages > 1" :page="page" :pages="pages" />
        </div>
      </div>
    </section>
    <StageButton v-show="far" size="sm" class="rl-up" @click="toTop"
      ><ChevronUp aria-hidden="true" />Top</StageButton
    >
  </div>
</template>

<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  useDebounceFn,
  useEventListener,
  useResizeObserver,
} from "@vueuse/core";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Search,
} from "lucide-vue-next";
import StageButton from "~/components/landing/stage/StageButton.vue";
import ReportsListEmpty from "~/components/reports/ListEmpty.vue";
import ReportsListSkeleton from "~/components/reports/ListSkeleton.vue";
import DateFilter from "~/components/reports/desk/DateFilter.vue";
import DeskTabs from "~/components/reports/desk/Tabs.vue";
import SortMenu from "~/components/reports/desk/SortMenu.vue";
import DeskPager from "~/components/reports/desk/Pager.vue";
import ReportRow from "~/components/reports/list/Row.vue";
import {
  averageOf,
  chartOf,
  readPeriod,
  useReportChart,
  winnerColor,
} from "~/composables/reportChart";
import {
  REPORTS_PAGE,
  useQuizReports,
  useRoomReports,
} from "~/composables/reportList";
import { roomCode } from "~/composables/reportsDesk";
import { toneOf } from "~/lib/stage/tones";

// The page puts itself back where it was left, once its rows are there.
definePageMeta({ layout: "stage", dockLeft: true, scrollToTop: false });

useSeoMeta({
  title: "Reports - jovVix",
  description:
    "View performance reports and analytics for your jovVix quiz sessions.",
  robots: "noindex, nofollow",
});

const QUIZ_COLUMNS = [
  { key: "title", label: "Quiz" },
  { key: "activated_from", label: "Started at" },
  { key: "activated_to", label: "Ended at" },
  { key: "participants", label: "Participants", center: true },
  { key: "questions", label: "Questions", center: true },
  { key: "accuracy", label: "Accuracy" },
];
const ROOM_COLUMNS = [
  { key: "code", label: "Room" },
  { key: "started", label: "Started at" },
  { key: "finished", label: "Ended at" },
  { key: "participants", label: "Participants", center: true },
  { key: "rounds", label: "Completed quizzes", center: true },
  { key: "ended", label: "Status" },
];

const route = useRoute();
/* another list starts at its first page */
const goQuery = (query, options) =>
  navigateTo(
    { path: route.path, query: { ...route.query, page: undefined, ...query } },
    options
  );
const page = computed(() => Math.max(1, Number(route.query.page) || 1));

const reportType = ref(route.query.type === "rooms" ? "rooms" : "quizzes");
const isQuizzes = computed(() => reportType.value === "quizzes");
const word = computed(() => (isQuizzes.value ? "show" : "room"));
watch(reportType, (type) => goQuery({ type }, { replace: true }));

/* ---- filters ---- */
const order = computed(() => route.query.order || "desc");
const orderBy = computed(() => route.query.orderBy || "activated_from");
const roomSort = ref({ key: "started", dir: "desc" });
const date = ref(route.query.date || "");
const roomDate = ref("");
const name = computed(() => route.query.name || "");
const nameInput = ref(route.query.name);
/* the periods the reader has stepped into, the widest first */
const path = computed(() =>
  String(route.query.period || "")
    .split(",")
    .map(readPeriod)
    .filter(Boolean)
);
const goToPeriod = (periods) =>
  goQuery({ period: periods.map((p) => p.key).join(",") || undefined });
const inside = computed(() => path.value.at(-1));

/* from the later of the two: the date that was picked, or the start of the period */
const startOf = (picked) => {
  const day = picked ? new Date(picked) : null,
    start = inside.value?.start;
  if (!day || Number.isNaN(day.getTime())) return start || null;
  return start && start > day ? start : day;
};
const quizFilter = computed(() => ({
  name: name.value,
  date: startOf(date.value)?.toISOString() || "",
  to: inside.value?.end.toISOString() || "",
}));
const setDate = (value) => {
  if (isQuizzes.value) date.value = value;
  else roomDate.value = value;
  if (path.value.length || page.value > 1) goToPeriod([]);
};
const debouncedSearch = useDebounceFn(
  (text) => goQuery({ name: text || undefined }),
  500
);
watch(nameInput, debouncedSearch);

/* ---- sorting ---- */
const columns = computed(() => (isQuizzes.value ? QUIZ_COLUMNS : ROOM_COLUMNS));
const sort = computed(() =>
  isQuizzes.value ? { key: orderBy.value, dir: order.value } : roomSort.value
);
/* A heading pressed again turns the list round; a new one starts with names from A and everything
   else from the newest or the most. */
const sortBy = (key, to) => {
  const now = sort.value,
    turned = now.dir === "asc" ? "desc" : "asc",
    first = key === "title" || key === "code" ? "asc" : "desc",
    dir = to || (key === now.key ? turned : first);
  if (isQuizzes.value) goQuery({ orderBy: key, order: dir });
  else {
    roomSort.value = { key, dir };
    if (page.value > 1) goQuery({});
  }
};

/* ---- the reports ---- */
const left = useState("reports-list-left", () => null);
const kept =
  import.meta.client && left.value?.path === route.fullPath ? left.value : null;
left.value = null;
const quizzes = useQuizReports({
  active: isQuizzes,
  page,
  filter: quizFilter,
  order,
  orderBy,
  kept: isQuizzes.value ? kept : null,
});
const rooms = useRoomReports({
  active: computed(() => !isQuizzes.value),
  page,
  from: computed(() => startOf(roomDate.value)),
  to: computed(() => inside.value?.end),
  sort: roomSort,
});
if (kept?.roomSort) {
  roomSort.value = kept.roomSort;
  roomDate.value = kept.roomDate;
}
const list = computed(() => (isQuizzes.value ? quizzes : rooms));
const rows = computed(() => list.value.rows.value);
const reports = computed(() => list.value.reports.value);
const total = computed(() => list.value.total.value);
const pages = computed(() => Math.ceil(total.value / REPORTS_PAGE));
/* the place in the whole list of the first row on this page */
const from0 = computed(() => (page.value - 1) * REPORTS_PAGE);
const failed = computed(() => list.value.error.value);
useSessionExpiredRedirect(computed(() => list.value.error.value));

const nameOf = (report) =>
  isQuizzes.value ? report.name : `Room ${roomCode(report.code)}`;
const hrefOf = (report) =>
  isQuizzes.value
    ? `/admin/reports/${report.id}?title=${encodeURIComponent(report.name)}`
    : `/room/report/${report.id}`;
const emptyState = computed(() => {
  if (total.value)
    return {
      title: `No ${isQuizzes.value ? "quiz" : "room"} reports on this page`,
      description: "Go to a previous page to see available reports.",
    };
  if (path.value.length)
    return {
      title: `Nothing was played in ${inside.value.name}`,
      description: "Go back to all reports, or pick another date.",
    };
  if (!isQuizzes.value)
    return roomDate.value
      ? {
          title: "No rooms match the selected date",
          description: "Choose an earlier date or clear the date filter.",
        }
      : {
          title: "No room reports yet",
          description: "Reports appear here after you host a quiz in a room.",
        };
  if (name.value || date.value)
    return {
      title: "No matching quiz reports",
      description: !date.value
        ? "Try a different quiz title."
        : name.value
          ? "Try a different quiz title or clear the date filter."
          : "Choose an earlier date or clear the date filter.",
    };
  return {
    title: "No quiz reports yet",
    description: "Reports appear here after you finish hosting a quiz.",
  };
});

/* ---- the chart ---- */
const byDate = computed(() =>
  ["started", "activated_from"].includes(sort.value.key)
);
const chart = computed(() =>
  chartOf(reports.value, {
    word: word.value,
    oldestFirst: byDate.value && sort.value.dir === "asc",
  })
);
/* sorted by date, the list says where each period starts, and at its top which one goes on */
const sectionAt = (k) => {
  const { unit, bars, barOf } = chart.value;
  if (!byDate.value || unit === "show") return null;
  if (k !== from0.value && barOf[k] === barOf[k - 1]) return null;
  return bars[barOf[k]];
};
const stats = computed(() => {
  if (!reports.value.length) return null;
  const average = averageOf(reports.value),
    players = reports.value.reduce((sum, r) => sum + r.participants, 0),
    some = (n, one) => ({
      value: n.toLocaleString(),
      label: n === 1 ? one : `${one}s`,
    });
  return [
    some(reports.value.length, word.value),
    some(players, "player"),
    { value: average == null ? "–" : `${average}%`, label: "correct" },
  ];
});
const hint = computed(() => {
  if (!reports.value.length) return "";
  return chart.value.unit === "show"
    ? `Each bar is one ${word.value}.`
    : `Each bar is a ${chart.value.unit}. Pick one.`;
});

const root = ref(null),
  top = ref(null),
  card = ref(null),
  bar = ref(null),
  listEl = ref(null),
  search = ref(null);
const stage = useStage();
const { tell, at, more } = useReportChart("reports");
const ends = ref({ left: 0, right: 0 }),
  pans = ref({ left: {}, right: {} }),
  far = ref(false);

/* the row the reader is on */
const current = ref(-1);
const mark = (k) => {
  current.value = k;
  const report = reports.value[k];
  if (!report) return;
  tell("focus", {
    i: chart.value.barOf[k],
    color: winnerColor(rows.value?.[k - from0.value]?.winner),
    players: report.participants,
  });
  ends.value = more();
};

/* The space the chart has: between the menu and the list as they are before anything is scrolled. The
   stage stands still while the list scrolls. The rows that go up behind the list's bar are cut off
   there. The words leave with the page, and the list goes over the stage. */
const wordsBox = (element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  const { left, top, right, bottom } = range.getBoundingClientRect(),
    y = window.scrollY;
  return [left, top + y, right, bottom + y];
};
const fit = () => {
  if (!bar.value) return;
  const W = window.innerWidth,
    H = window.innerHeight,
    wide = W > 860,
    nav =
      document.querySelector("[data-stage-nav]")?.getBoundingClientRect()
        .bottom || 0;
  top.value.style.top = `${nav + (wide ? 20 : 10)}px`;
  const b = bar.value.getBoundingClientRect(),
    rest = card.value.getBoundingClientRect().top + window.scrollY,
    cut = b.bottom - 14 - listEl.value.getBoundingClientRect().top;
  listEl.value.style.clipPath =
    cut > 0 ? `inset(${cut}px -14px -14px -4px)` : "";
  const sheet = card.value.getBoundingClientRect(),
    head = top.value.getBoundingClientRect(),
    /* the words beside the chart; the title is above it */
    words = [...top.value.children].map(wordsBox),
    /* The same room on both sides, so the stage stands exactly in the middle: what the words take,
       and on a small window no more than that. */
    side =
      W > 1100
        ? Math.max(head.right + 10, W - sheet.right - 10)
        : Math.max(...words.slice(1).map((box) => box[2])) + 14,
    inset = {
      top: wide ? nav + 6 : words.at(-1)[3] + 2,
      left: wide ? side : 6,
      right: wide ? W - (sheet.left + sheet.right - side) : 6,
      bottom: H - rest + 8,
    },
    y = `${(inset.top + rest) / 2 + 14}px`;
  ends.value = more();
  /* they leave before the menu, or they would show above it */
  const opacity = window.scrollY > 40 ? 0 : 1,
    pointerEvents = opacity ? "auto" : "none";
  pans.value = {
    left: { top: y, left: `${inset.left}px`, opacity, pointerEvents },
    right: { top: y, right: `${inset.right}px`, opacity, pointerEvents },
  };
  if (ends.value.left || ends.value.right) {
    inset.left += wide ? 50 : 34;
    inset.right += wide ? 50 : 34;
  }
  tell("inset", inset);
  tell("back", window.scrollY / 300);
  /* nobody sits within 24px of the menu, nor behind the words, nor in the same seats on the other side: the house stays even */
  const across = sheet.left + sheet.right;
  stage.cover = [[0, 0, W, nav + 14]].concat(
    wide
      ? words.flatMap(([, t, r, b]) => [
          [0, t, r, b],
          [across - r, t, W, b],
        ])
      : words
  );
};

/* the row under the mouse, else the first whole row below the bar */
let over = null;
const rowAt = (x, y) => {
  const row = document.elementFromPoint(x, y)?.closest?.("[data-row]");
  return row ? Number(row.dataset.row) : -1;
};
const follow = () => {
  if (!bar.value || !rows.value?.length) return;
  const H = window.innerHeight,
    below = document.documentElement.scrollHeight - H - window.scrollY;
  far.value = window.scrollY > H * 1.5;
  if (over) {
    const k = rowAt(...over);
    if (k >= 0) return mark(k);
  }
  if (below < 4 && window.scrollY > 40)
    return mark(from0.value + rows.value.length - 1);
  const b = bar.value.getBoundingClientRect(),
    k = [44, 90, 14]
      .map((dy) => rowAt(b.left + b.width * 0.42, b.bottom + dy))
      .find((row) => row >= 0);
  if (k !== undefined) mark(k);
  else if (current.value < 0) mark(from0.value);
};
const overRow = (event) => {
  if (event.pointerType !== "mouse") return;
  over = [event.clientX, event.clientY];
  const row = event.target.closest("[data-row]");
  if (row) mark(Number(row.dataset.row));
};
const focusRow = (event) => {
  const row = event.target.closest("[data-row]");
  if (!row || !event.target.matches(":focus-visible")) return;
  mark(Number(row.dataset.row));
  const hidden =
    bar.value.getBoundingClientRect().bottom - row.getBoundingClientRect().top;
  if (hidden > 0) window.scrollBy(0, -hidden - 8);
};

const pan = (way) => {
  tell("page", way);
  ends.value = more();
};
/* A report's bar marks its row and opens it; a period's bar narrows the list to it. */
const pressBar = (k) => {
  const { unit, bars } = chart.value;
  if (unit !== "show") goToPeriod([...path.value, readPeriod(bars[k].period)]);
  else openReport(reports.value[k]);
};
const barAt = (event) => {
  const { target } = event,
    page = root.value;
  if (!page || !(target instanceof Element)) return -1;
  /* only the open stage: not the list, a button, the menu or anything that lies over the page */
  const open = page.contains(target)
    ? !target.closest(".rl-card,a,button")
    : target.contains(page) || target.tagName === "CANVAS";
  return open ? at(event.clientX, event.clientY) : -1;
};
const point = (k) => {
  document.body.style.cursor = k >= 0 ? "pointer" : "";
  tell("hover", k);
};
if (import.meta.client) {
  useEventListener(document, "pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const k = barAt(event);
    point(k);
    if (k >= 0 && chart.value.unit === "show") mark(k);
  });
  useEventListener(document, "click", (event) => {
    const k = barAt(event);
    if (k >= 0) pressBar(k);
  });
  useEventListener(document, "keydown", (event) => {
    if (
      event.key !== "/" ||
      event.ctrlKey ||
      event.metaKey ||
      event.target.closest?.("input,select,textarea,[role=dialog]")
    )
      return;
    if (!search.value) return;
    event.preventDefault();
    search.value.focus();
  });
  useEventListener(
    window,
    "scroll",
    () => {
      fit();
      follow();
    },
    { passive: true }
  );
  useEventListener(window, "resize", () => {
    fit();
    follow();
  });
}
useResizeObserver([top, bar], fit);

/* where the list's bar comes to rest under the chart */
const restingPlace = () =>
  card.value.offsetTop - parseFloat(getComputedStyle(bar.value).top);
const toTop = () =>
  window.scrollTo({
    top: 0,
    behavior:
      window.scrollY > 6000 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
  });

onMounted(() => {
  const scroll = (y) => window.scrollTo({ top: y, behavior: "instant" });
  /* where the list was left; until its rows and its chart are both there, nothing else scrolls */
  let back = kept?.y || 0;
  if (!back) scroll(0);
  const goBack = () => {
    scroll(back);
    if (rows.value && reports.value.length) back = 0;
  };
  let turned = false;
  watch(page, () => {
    turned = true;
    current.value = -1;
    over = null;
  });
  /* another chart: another filter, tab or order */
  watch(
    chart,
    (next) => {
      current.value = -1;
      tell(
        "show",
        next.bars.length
          ? {
              mode: "chart",
              cur: next.barOf[from0.value] ?? next.barOf[0],
              list: next.bars,
            }
          : null
      );
      nextTick(() => {
        if (!bar.value) return;
        if (back) goBack();
        else scroll(Math.min(window.scrollY, restingPlace()));
        fit();
        follow();
      });
    },
    { immediate: true }
  );
  /* the rows of the new list, or of another page of it */
  watch(
    rows,
    () =>
      nextTick(() => {
        if (!bar.value) return;
        if (back) goBack();
        else if (turned) {
          /* another page is read from its top, and the keyboard stays on the page numbers */
          scroll(Math.min(window.scrollY, restingPlace()));
          listEl.value
            .querySelector('.rpt-pg[aria-current="page"]')
            ?.focus({ preventScroll: true });
        }
        turned = false;
        fit();
        follow();
      }),
    { immediate: true }
  );
});
onBeforeUnmount(() => {
  stage.cover = null;
  document.body.style.cursor = "";
});

/* ---- opening a report ---- */
const leaveTo = (to) => {
  left.value = {
    path: route.fullPath,
    y: window.scrollY,
    rows: quizzes.rows.value,
    total: quizzes.total.value,
    roomSort: roomSort.value,
    roomDate: roomDate.value,
  };
  return navigateTo(to);
};
// The title names the downloaded PDF; the report API does not return it.
const openReport = (report) =>
  leaveTo(
    isQuizzes.value
      ? { path: `/admin/reports/${report.id}`, query: { title: report.name } }
      : `/room/report/${report.id}`
  );
</script>

<style>
@import "@/assets/css/reports.css";
@import "@/assets/css/reports-list.css";
</style>
