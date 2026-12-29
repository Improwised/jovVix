import { onBeforeUnmount, onMounted } from "vue";
import { useStage } from "@/composables/useStage";
import { avatarColorFor } from "@/lib/stage/avatar";

/* What the reports list and the bar chart over it (lib/stage/chart.js) have to agree on.
   A chart never tries to show ten thousand reports: it picks the unit that fits.
     up to 14 reports              one bar is one report
     more, on several days         one bar is one day
     more, over several months     one bar is one month, or one year after 40 months
   Reports here are { id, title, started, participants, accuracy }. */

const FEW = 14,
  MANY_MONTHS = 40;

const pad = (n) => String(n).padStart(2, "0");
const say = (date, options) =>
  date.toLocaleDateString("en-GB", options).replace(/Sept\b/, "Sep");
const PERIODS = {
  year: {
    of: (d) => `${d.getFullYear()}`,
    short: { year: "numeric" },
    long: { year: "numeric" },
  },
  month: {
    of: (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`,
    short: { month: "short", year: "2-digit" },
    long: { month: "long", year: "numeric" },
  },
  day: {
    of: (d) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    short: { day: "numeric", month: "short" },
    long: { day: "numeric", month: "long", year: "numeric" },
  },
};

/* "2026", "2026-12" or "2026-12-08" as a stretch of the reader's own calendar; null when it is
   none of these. `end` is the first moment after it. */
export const readPeriod = (key) => {
  if (!/^\d{4}(-\d{2}){0,2}$/.test(key || "")) return null;
  const [y, m, d] = key.split("-").map(Number),
    unit = d ? "day" : m ? "month" : "year",
    start = new Date(y, (m || 1) - 1, d || 1),
    end = d
      ? new Date(y, m - 1, d + 1)
      : m
        ? new Date(y, m, 1)
        : new Date(y + 1, 0, 1);
  /* 2026-13 or 2026-02-31 */
  if (PERIODS[unit].of(start) !== key) return null;
  return { key, unit, start, end, name: say(start, PERIODS[unit].long) };
};

const clock = (date) =>
  date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export const plural = (n, word) =>
  `${n.toLocaleString()} ${n === 1 ? word : word === "quiz" ? "quizzes" : `${word}s`}`;

/* the average of a set of reports, every player counting once; null when there is nothing to grade */
export const averageOf = (reports) => {
  let players = 0,
    sum = 0;
  reports.forEach((r) => {
    if (r.accuracy == null) return;
    players += r.participants;
    sum += r.accuracy * r.participants;
  });
  return players ? Math.round(sum / players) : null;
};

/* what stands under each bar: its day, or the time when they were all on one day */
export const barDays = (dates) => {
  const oneDay =
    dates.length > 1 && new Set(dates.map(PERIODS.day.of)).size === 1;
  return dates.map((d) => (oneDay ? clock(d) : say(d, PERIODS.day.short)));
};

const unitOf = (dates) => {
  if (dates.length <= FEW) return "show";
  const different = (unit) => new Set(dates.map(PERIODS[unit].of)).size,
    months = different("month");
  if (months > MANY_MONTHS) return "year";
  if (months > 1) return "month";
  return different("day") > 1 ? "day" : "show";
};

/* What one bar stands for, and which bar each report belongs to. `word` is what one report is
   called: "show" or "room". */
export const chartOf = (reports, { word, oldestFirst = false }) => {
  const dates = reports.map((r) => new Date(r.started)),
    unit = unitOf(dates);
  if (unit === "show") {
    const days = barDays(dates);
    return {
      unit,
      barOf: reports.map((_, i) => i),
      bars: reports.map((r, i) => ({
        key: r.id,
        sig: `${r.accuracy} ${days[i]}`,
        value: r.accuracy == null ? null : Math.round(r.accuracy),
        day: days[i],
        players: r.participants,
      })),
    };
  }
  const groups = new Map();
  reports.forEach((r, i) => {
    const key = PERIODS[unit].of(dates[i]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  });
  const keys = [...groups.keys()].sort();
  if (!oldestFirst) keys.reverse();
  const place = new Map(keys.map((key, i) => [key, i]));
  return {
    unit,
    barOf: dates.map((date) => place.get(PERIODS[unit].of(date))),
    bars: keys.map((key) => {
      const inside = groups.get(key),
        { start, name } = readPeriod(key),
        value = averageOf(inside);
      return {
        key: `${word} ${key}`,
        sig: `${inside.length} ${value}`,
        value,
        count: plural(inside.length, word),
        day: say(start, PERIODS[unit].short),
        period: key,
        name,
      };
    }),
  };
};

/* the player on the bar is the winner: in their own colour, or white and without the cup */
export const winnerColor = (name) => (name ? avatarColorFor(name) : "");

/* Talks to the chart from a page. The scene may be ready later than the page: then it is told the
   newest of each thing at once. `place` is the stage's name for the page. */
export const useReportChart = (place) => {
  const stage = useStage(),
    waiting = new Map();
  let gone = false;
  onMounted(() => {
    stage.route = place;
    stage.players = 0;
    stage.whenReady(() => {
      if (gone) return;
      ["place", "show", "inset", "focus", "lift"].forEach((name) => {
        if (waiting.has(name)) stage.chart(name, waiting.get(name));
      });
      waiting.clear();
    });
  });
  onBeforeUnmount(() => {
    gone = true;
  });
  const tell = (name, value) => {
    if (stage.on) stage.chart(name, value);
    else waiting.set(name, value);
  };
  if (import.meta.client) tell("place", place);
  return {
    tell,
    /* which bar (or question) is at this point of the window; -1: none */
    at: (x, y) => stage.chart("at", [x, y]) ?? -1,
    /* how many bars are off each end */
    more: () => stage.chart("more") || { left: 0, right: 0 },
  };
};
