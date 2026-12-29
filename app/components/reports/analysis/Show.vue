<template>
  <div>
    <!-- The page's length: one stretch of scrolling for every chapter. -->
    <div ref="track" class="an-track" aria-hidden="true">
      <i v-for="(height, i) in lengths" :key="i" :style="{ height }"></i>
    </div>
    <PlayHud
      ref="hud"
      class="an"
      :class="{ scrolled, 'an-flat': flat, 'is-mine': mine }"
      rested
      :phone-top="92.34"
    >
      <template #top>
        <h1 class="pq-count pq-num">{{ heading }}</h1>
        <span v-if="title" class="pq-note an-title" :title="title">{{
          title
        }}</span>
      </template>

      <section
        ref="screen"
        class="an-screen"
        :class="{ late: !still }"
        :style="flat ? { translate: `-50% ${-scrollTop}px` } : undefined"
        :inert="chapter > 0"
        aria-label="Results screen"
      >
        <slot name="screen" :go="go" />
      </section>

      <!-- The part of the window the chapters take: the camera frames the stage beside it. -->
      <div
        v-show="chapter > 0"
        class="an-gutter"
        data-pq-inset
        aria-hidden="true"
      ></div>
      <div class="an-win" @focusin="follow">
        <div ref="flow" class="an-flow">
          <div class="ch ch0"></div>
          <section
            v-for="(question, k) in questions"
            :key="question.no"
            class="ch"
            :class="stateOf(k + 1)"
          >
            <article class="ch-card">
              <slot
                name="question"
                :question="question"
                :picked="picked"
                :listed="flat || !drawable(question)"
              />
            </article>
          </section>
          <section
            v-if="questions.length && $slots.people"
            class="ch"
            :class="stateOf(questions.length + 1)"
          >
            <article class="ch-card">
              <slot
                name="people"
                :selected="selected"
                :lit="lit"
                :select="select"
                :go="go"
              />
            </article>
          </section>
        </div>
      </div>

      <button
        v-if="picked && !mine"
        type="button"
        class="an-fol pq-glass"
        aria-label="Stop showing this player's answers"
        @click="select(selected)"
      >
        <StageAvatar :color="picked.color" />
        <span
          >Showing <b>{{ picked.name }}</b
          >'s answers</span
        >
        <span class="an-x"><X aria-hidden="true" /></span>
      </button>

      <template #id><slot name="id" /></template>
      <template #status>
        <nav v-if="questions.length" class="an-steps" aria-label="Chapters">
          <button
            type="button"
            class="an-step wide"
            :aria-current="chapter === 0 ? 'step' : undefined"
            @click="go(0)"
          >
            {{ mine ? "Summary" : "Recap" }}
          </button>
          <div ref="strip" class="an-strip" :class="strips">
            <i ref="pin" class="an-pin" aria-hidden="true"></i>
            <button
              v-for="question in questions"
              :key="question.no"
              type="button"
              class="an-step"
              :class="markOf(question)"
              :aria-current="chapter === question.no ? 'step' : undefined"
              :aria-label="`Question ${question.no} of ${questions.length}`"
              @click="go(question.no)"
            >
              {{ question.no }}
            </button>
          </div>
          <AnalysisJump
            v-if="strips.over"
            :questions="questions"
            :chapter="chapter"
            :mark-of="markOf"
            @go="go"
          />
          <button
            v-if="$slots.people"
            type="button"
            class="an-step wide"
            aria-label="Participants"
            :aria-current="chapter > questions.length ? 'step' : undefined"
            @click="go(questions.length + 1)"
          >
            <Users aria-hidden="true" /><span class="hide-xs"
              >Participants</span
            >
          </button>
        </nav>
      </template>
      <template #right><slot name="right" /></template>
    </PlayHud>
  </div>
</template>

<script setup>
import { Users, X } from "lucide-vue-next";
import { useEventListener, useResizeObserver } from "@vueuse/core";
import PlayHud from "@/components/Quiz/PlayHud.vue";
import AnalysisJump from "@/components/reports/analysis/Jump.vue";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import { useStage, useStageUi } from "@/composables/useStage";

/* A finished quiz, read by scrolling. The stage stays where it is and the scroll drives it:
   first the results screen with the recap; then every question in turn, replayed on the stage
   with its facts passing beside it; then everyone who played. The rail at the bottom shows
   where you are and jumps anywhere. Every size and time here is the prototype's (v24). */
const props = defineProps({
  heading: { type: String, required: true },
  title: { type: String, default: "" },
  questions: { type: Array, required: true },
  players: { type: Array, required: true },
  /* the player whose own results these are: only their answers are told, never the room's */
  mine: { type: Object, default: null },
});

const stage = useStage();
const stageUi = useStageUi();
const track = ref(null),
  hud = ref(null),
  screen = ref(null),
  flow = ref(null),
  strip = ref(null),
  pin = ref(null);
/* no 3D: the same page on paper, with every question written out */
const flat = computed(() => stageUi.value.noGl);
const still = ref(false);
const ready = ref(false);
const chapter = ref(0);
const reached = ref(0);
const scrollTop = ref(0);
const scrolled = computed(() => scrollTop.value > 30);
const lengths = ref([]);
const strips = reactive({ over: false, ml: false, mr: false });
const selected = ref(-1);
const lit = ref(-1);
const picked = computed(
  () => props.mine || props.players[selected.value] || null
);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const stateOf = (i) => ({
  in: i <= reached.value,
  cur: i === chapter.value,
});
/* on the rail, how the followed player did on each question */
const markOf = (question) =>
  picked.value
    ? "f" + answerStatus(question, picked.value.picks[question.no - 1]).tone
    : "";

/* ---- pictures: drawn onto the question's card on the stage, when their server allows it ---- */
const pictures = reactive(new Map());
watch(
  () => props.questions,
  (questions) => {
    if (!import.meta.client) return;
    questions.forEach((question) => {
      const src = question.media === "image" ? question.resource : "";
      if (!src || pictures.has(src)) return;
      pictures.set(src, null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        pictures.set(src, markRaw(img));
        const now = props.questions[chapter.value - 1];
        if (shown && now?.resource === src) stage.play("show", cardOf(now));
      };
      img.onerror = () => pictures.set(src, false);
      img.src = src;
    });
  },
  { immediate: true }
);
/* the stage draws words; anything else is written out in the chapter */
const drawable = (question) =>
  question.optionsMedia === "text" &&
  question.options.length <= ANSWER_LETTERS.length &&
  !(question.media === "image" && pictures.get(question.resource) === false);

/* ---- the stage follows the chapter ---- */
let shown = 0,
  token = 0,
  drop = true,
  timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const cardOf = (question) => {
  const card = {
    key: `an/${question.no}/${selected.value}`,
    n: question.no,
    total: props.questions.length,
    cat: question.survey ? "SURVEY" : "M.C.Q.",
    text: question.text,
    opts: question.options.map((option) =>
      question.optionsMedia === "text"
        ? option.text
        : question.optionsMedia === "image"
          ? "Picture"
          : "Code"
    ),
    survey: question.survey,
    tag: props.mine ? "YOU" : "PICK",
  };
  if (question.media === "code") card.code = question.resource;
  if (question.media === "image")
    card.img = pictures.get(question.resource) || null;
  return card;
};
const drive = () => {
  if (!ready.value || !props.questions.length) return;
  const ch = chapter.value,
    count = props.questions.length,
    isQuestion = ch >= 1 && ch <= count;
  stage.room({
    n: props.players.length,
    colors: props.players.map((player) => player.color),
  });
  stage.screenShow(ch === 0, drop && !still.value);
  drop = false;
  stage.house(ch === count + 1);
  hud.value?.measure();
  if (!isQuestion) {
    token++;
    shown = 0;
    stage.play("phase", { p: "off", on: false });
    light();
    return;
  }
  if (shown === ch) return;
  const first = !shown,
    mine = ++token,
    question = props.questions[ch - 1],
    follow = picked.value,
    alive = () => mine === token,
    end = props.mine ? follow.picks[ch - 1].time : question.avg,
    /* a quiz from before durations were kept: the clock then runs to a full bar */
    span = question.duration || end || 1;
  shown = ch;
  stage.play(first ? "show" : "swap", cardOf(question));
  stage.play("timer", { f: 0, secs: 0, hot: false });
  /* the clock runs up to the time the room took on average (or the reader took), and stops */
  const from = performance.now() + (first ? 350 : 600);
  const tick = (now) => {
    if (!alive()) return;
    const u = still.value ? 1 : clamp((now - from) / 900, 0, 1),
      e = 1 - Math.pow(1 - u, 3);
    stage.play("timer", {
      f: clamp((end * e) / span, 0, 1),
      secs: Math.round(end * e),
      hot: false,
    });
    if (u < 1) requestAnimationFrame(tick);
  };
  tick(performance.now());
  later(
    () => {
      if (!alive()) return;
      const all = question.answered;
      stage.play("reveal", {
        correct: question.options
          .map((option, i) => (option.right ? i : -1))
          .filter((i) => i >= 0),
        picks: follow ? follow.picks[ch - 1].at : [],
        pct: props.mine
          ? null
          : question.counts.map((n) => (all ? Math.round((n / all) * 100) : 0)),
        counts: props.mine ? null : question.counts,
        party: false,
      });
      stage.hop(
        props.players
          .map((player, k) => {
            const pick = player.picks[ch - 1];
            return (question.survey ? pick.answered : pick.ok) ? k : -1;
          })
          .filter((k) => k >= 0)
      );
    },
    still.value ? 0 : first ? 800 : 1050
  );
};

/* ---- sizes: the screen's panel, the window the chapters pass through, the page's length ---- */
let tops = [],
  heights = [],
  wide = true,
  H = 0,
  /* on a phone the chapters pass below the stage; with no stage to show they get the whole page */
  winTop = 0,
  sizeKey = "";
const layout = () => {
  const el = screen.value,
    root = hud.value?.$el,
    bar = root?.querySelector(".pq-bot");
  if (!el || !bar || !flow.value) return;
  const W = window.innerWidth;
  H = window.innerHeight;
  wide = W >= 900;
  const barTop = bar.getBoundingClientRect().top,
    top = wide ? 74 : 60,
    free = barTop - top,
    winH = H - (winTop = wide || flat.value ? 0 : Math.round(H * 0.42));
  root.style.setProperty("--winh", winH + "px");
  root.style.setProperty("--bar", Math.round(H - barTop + 14) + "px");
  const w = wide ? Math.round(clamp(W * 0.52, 600, 900)) : W - 72,
    most = wide
      ? Math.round(clamp(free * 0.76, 320, 580))
      : Math.round(clamp(free - 110, 340, 640)),
    key = `${W}x${H}/${Math.round(barTop)}/${props.questions.length}`;
  el.style.width = w + "px";
  const list = el.querySelector(".scr-right");
  if (sizeKey !== key) {
    /* the screen is sized for its headline side and five question rows, which is the whole list
       of a short quiz; a longer quiz has the same screen, and its list scrolls inside it */
    const extra = [...el.querySelectorAll(".an-qr")].slice(5);
    extra.forEach((row) => (row.style.display = "none"));
    el.style.height = "auto";
    const height = Math.round(clamp(el.offsetHeight, wide ? 300 : 340, most));
    extra.forEach((row) => (row.style.display = ""));
    el.style.height = height + "px";
    sizeKey = key;
  }
  const h = el.offsetHeight;
  list?.classList.toggle("more", list.scrollHeight > list.clientHeight + 4);
  if (ready.value && props.questions.length)
    stage.screen({
      el,
      w,
      h,
      fy: (wide ? top + free * 0.49 : top + 92 + (free - 92) / 2) / H,
      phone: !wide,
    });
  /* a chapter is as long as its card needs, and never shorter than the window it is read in; the
     first is one full screen, the distance over which the results screen is drawn up */
  const parts = [...flow.value.children];
  parts[0].style.height = H + "px";
  tops = [];
  heights = parts.map((part, i) =>
    i === 0 ? H : Math.max(part.offsetHeight, winH)
  );
  let y = 0;
  heights.forEach((height) => {
    tops.push(y);
    y += height;
  });
  const rest = Math.max(0, H - heights[heights.length - 1]);
  const next = [...heights, rest].map((height) => height + "px");
  if (String(next) !== String(lengths.value)) lengths.value = next;
  hud.value?.measure();
};

/* ---- the scroll drives everything ---- */
const readScroll = () => {
  if (!track.value || !flow.value || !tops.length) return;
  const s = Math.max(0, -track.value.getBoundingClientRect().top),
    count = props.questions.length;
  scrollTop.value = s;
  flow.value.style.transform = `translate3d(0,${-s.toFixed(1)}px,0)`;
  let ch = 0;
  for (let i = 1; i < tops.length; i++)
    if (s >= tops[i] - H * (wide ? 0.42 : 0.3)) ch = i;
  stage.screenLift(tops.length > 1 ? clamp(s / (H * 0.7), 0, 1) : 0);
  if (ch !== chapter.value) {
    chapter.value = ch;
    reached.value = Math.max(reached.value, ch);
    /* the page redraws first, so the stage is told the room the new chapter leaves it */
    nextTick(drive);
  }
  movePin(clamp(ch + (s - tops[ch]) / heights[ch], 0, tops.length - 1), count);
  light();
};
/* the marker travels along the rail with the scroll; a long quiz's numbers slide under it */
const movePin = (at, count) => {
  const box = strip.value,
    steps = box ? [...box.querySelectorAll(".an-step")] : [];
  if (!steps.length || !pin.value) return;
  const a = clamp(Math.floor(at), 1, count),
    b = clamp(a + 1, 1, count),
    u = at < 1 ? 0 : clamp((at - a - 0.55) / 0.45, 0, 1),
    e = u * u * (3 - 2 * u),
    A = steps[a - 1],
    B = steps[b - 1],
    x = A.offsetLeft + (B.offsetLeft - A.offsetLeft) * e,
    w = A.offsetWidth + (B.offsetWidth - A.offsetWidth) * e,
    over = box.scrollWidth - box.clientWidth;
  Object.assign(pin.value.style, {
    transform: `translateX(${x.toFixed(1)}px)`,
    width: w.toFixed(1) + "px",
    opacity: chapter.value >= 1 && chapter.value <= count ? 1 : 0,
  });
  const slide = clamp(x + w / 2 - box.clientWidth / 2, 0, Math.max(0, over));
  if (over > 1) box.scrollLeft = slide;
  strips.over = over > 1;
  strips.ml = over > 1 && slide > 2;
  strips.mr = over > 1 && slide < over - 2;
};
/* among the participants, the follow spot rests on the player whose row is at the middle of the
   column; once a player has been picked it stays on them */
const light = () => {
  if (chapter.value !== props.questions.length + 1) {
    lit.value = -1;
    return;
  }
  let best = selected.value;
  if (best < 0) {
    const top = winTop,
      middle = top + (H - top) * (wide ? 0.5 : 0.4);
    let near = Infinity;
    flow.value.querySelectorAll("[data-player]").forEach((row) => {
      const box = row.getBoundingClientRect(),
        away = Math.abs((box.top + box.bottom) / 2 - middle);
      if (away < near) {
        near = away;
        best = Number(row.dataset.player);
      }
    });
  }
  lit.value = best;
  stage.spot(best);
};

const go = (ch) => {
  const to = clamp(ch, 0, tops.length - 1);
  if (!track.value || !tops.length) return;
  window.scrollTo({
    top:
      track.value.getBoundingClientRect().top +
      window.scrollY +
      tops[to] +
      (to ? 1 : 0),
    behavior: still.value ? "auto" : "smooth",
  });
};
/* picking a participant (or letting go of them): one choice that shows everywhere at once */
const select = async (k, from) => {
  const row = from?.closest?.("[data-player]"),
    before = row ? row.getBoundingClientRect().top : 0;
  selected.value = k === selected.value ? -1 : k;
  shown = 0;
  await nextTick();
  layout();
  await nextTick();
  readScroll();
  drive();
  if (!row?.isConnected) return;
  /* a picked row is brought to the top of the column, so its answers are in view; letting go
     leaves the page where it is */
  const opened = selected.value >= 0,
    away =
      row.getBoundingClientRect().top -
      (opened ? (winTop ? winTop + 14 : 92) : before);
  if (Math.abs(away) > 1)
    window.scrollBy({
      top: away,
      behavior: opened && !still.value ? "smooth" : "instant",
    });
};
/* the keyboard walks through cards that are moved by the page's scroll, not by their own: the
   page is scrolled to whatever takes the focus */
const follow = (event) => {
  if (!event.target.matches(":focus-visible")) return;
  const box = event.target.getBoundingClientRect(),
    top = winTop ? winTop + 24 : 92,
    bottom = H - (wide ? 120 : 110);
  if (box.top < top) window.scrollBy({ top: box.top - top });
  else if (box.bottom > bottom)
    window.scrollBy({ top: Math.min(box.bottom - bottom, box.top - top) });
};
defineExpose({ go });

let frame = 0;
const queue = () => {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    readScroll();
  });
};
const refresh = () => {
  layout();
  nextTick(readScroll);
};
useEventListener("scroll", queue, { passive: true });
useEventListener("resize", refresh);
useEventListener("keydown", (event) => {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.target?.closest?.("input, textarea, select, [contenteditable]")
  )
    return;
  if (event.key === "ArrowRight") go(chapter.value + 1);
  else if (event.key === "ArrowLeft") go(chapter.value - 1);
  else return;
  event.preventDefault();
});
/* cards grow when names arrive, a list opens or a picture loads */
useResizeObserver(flow, refresh);
watch(
  () => [props.questions, props.players],
  () => {
    if (selected.value >= props.players.length) selected.value = -1;
    shown = 0;
    nextTick(() => {
      sizeKey = "";
      refresh();
      drive();
    });
  }
);

useHead({ htmlAttrs: { class: "an-snap" } });
onMounted(() => {
  stage.route = "analysis";
  stage.players = 0;
  still.value = matchMedia("(prefers-reduced-motion: reduce)").matches;
  layout();
  readScroll();
  document.fonts?.ready.then(() => {
    sizeKey = "";
    refresh();
  });
  stage.whenReady(() => {
    if (!track.value) return;
    ready.value = true;
    layout();
    drive();
    readScroll();
  });
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  timers.forEach(clearTimeout);
  token++;
  stage.play("phase", { p: "off", on: false });
  stage.screen(null);
  stage.room(null);
});
</script>

<style>
@import "@/assets/css/analysis.css";
</style>
