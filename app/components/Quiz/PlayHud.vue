<template>
  <div
    ref="root"
    class="pq"
    :class="[
      host ? 'is-host' : 'is-player',
      { 'is-board': board, 'is-flat': flat, 'is-finale': finale },
    ]"
    :data-phase="phase"
    :style="{
      '--pq-top': inset.top + 'px',
      '--pq-bottom': inset.bottom + 'px',
      '--pq-right': inset.right + 'px',
      '--pq-bar': inset.bar + 'px',
    }"
  >
    <header v-if="$slots.top" ref="top" class="pq-top pq-glass">
      <slot name="top" />
    </header>
    <slot />
    <aside
      v-if="$slots.rail"
      ref="side"
      class="pq-side"
      aria-label="Host panel"
    >
      <slot name="rail" />
    </aside>
    <footer ref="bot" class="pq-bot pq-glass">
      <div class="pq-id"><slot name="id" /></div>
      <div class="pq-left" aria-live="polite"><slot name="status" /></div>
      <div class="pq-right"><slot name="right" /></div>
    </footer>
  </div>
</template>

<script setup>
import { useResizeObserver, useEventListener } from "@vueuse/core";
import { useStage } from "@/composables/useStage";

/* The frame around a live show: a bar on top, a bar underneath and, for the host, a panel at
   the side. The middle is left to the stage. The frame measures how much of the window its
   parts cover and tells the stage, so the camera can centre the question, the rank board or
   the winners in the part that is free. Used by every screen of a live game. */
const props = defineProps({
  host: { type: Boolean, default: false },
  board: { type: Boolean, default: false },
  /* the winners' ceremony: the bottom bar carries the result and what to do next */
  finale: { type: Boolean, default: false },
  /* no stage: the page draws the question itself between the bars */
  flat: { type: Boolean, default: false },
  phase: { type: String, default: "" },
  /* the top bar is measured where it rests, and on a small screen the stage keeps at least this
     much clear above it (px): the analysis page's cameras were tuned that way */
  rested: { type: Boolean, default: false },
  phoneTop: { type: Number, default: 0 },
});

const stage = useStage();
const root = ref(null);
const top = ref(null);
const side = ref(null);
const bot = ref(null);
const inset = reactive({ top: 0, bottom: 0, right: 0, bar: 0 });

/* The prototype (v24) measures its top bar while the bar is still sliding in: 8px above its
   place over a question, 14px above it over the rank board. Its camera was tuned with those
   numbers, so the same ones are used here; with the bar's resting place the room would sit a
   little further back than the design. A small screen stacks its bars and has no such slide. */
const topLift = () =>
  window.innerWidth < 900 || props.rested ? 0 : props.board ? 14 : 8;
const measure = () => {
  if (!import.meta.client) return;
  const W = window.innerWidth,
    H = window.innerHeight;
  let t = 0,
    b = 0,
    r = 0;
  [top.value, side.value, bot.value].forEach((el) => {
    if (!el) return;
    let box = el.getBoundingClientRect();
    if (!box.height) return;
    /* the top bar slides in; it is measured where it comes to rest, not where the slide has
       got to, so the camera is told once and does not move again when the bar lands */
    if (el === top.value) {
      const rest = el.offsetTop + el.offsetHeight;
      box = {
        height: box.height,
        left: box.left,
        top: el.offsetTop,
        bottom: rest,
      };
    }
    /* a tall panel on the right narrows the view; anything else shortens it from above or below */
    if (box.height > H * 0.5 && box.left > W * 0.5)
      r = Math.max(r, W - box.left + 8);
    else if (box.bottom < H * 0.45)
      t = Math.max(t, box.bottom + 8 - (el === top.value ? topLift() : 0));
    else if (box.top > H * 0.45) b = Math.max(b, H - box.top + 8);
  });
  if (W < 900) t = Math.max(t, props.phoneTop);
  /* how much of the window the bottom bar takes, for anything that stands on top of it */
  const bar = bot.value
    ? Math.round(H - bot.value.getBoundingClientRect().top)
    : 0;
  /* a sheet the page puts in front of the stage: beside it on a wide screen, under it on a phone */
  root.value?.querySelectorAll("[data-pq-inset]").forEach((el) => {
    const box = el.getBoundingClientRect();
    if (!box.height) return;
    if (box.width < W * 0.72 && box.left > W * 0.3)
      r = Math.max(r, W - box.left + 8);
    else if (box.top > H * 0.2) b = Math.max(b, H - box.top + 8);
  });
  if (
    t === inset.top &&
    b === inset.bottom &&
    r === inset.right &&
    bar === inset.bar
  )
    return;
  Object.assign(inset, { top: t, bottom: b, right: r, bar });
  stage.whenReady(() => stage.play("inset", { top: t, bottom: b, right: r }));
};

onMounted(() => {
  measure();
  stage.whenReady(() =>
    stage.play("inset", {
      top: inset.top,
      bottom: inset.bottom,
      right: inset.right,
    })
  );
});
onUpdated(measure);
useResizeObserver([top, side, bot], measure);
useEventListener("resize", measure);
defineExpose({ measure, inset });
</script>

<style>
/* The live show's frame. Everything here is under .pq, so nothing leaks to other pages. */
.pq {
  position: fixed;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  font-family: var(--font-stage, "Instrument Sans", system-ui, sans-serif);
  color: var(--jv-ink);
}
.pq > * {
  pointer-events: auto;
}
.pq-glass {
  background: var(--jv-white);
  border: 2.5px solid var(--jv-ink);
  border-radius: 16px;
  box-shadow: 4px 4px 0 var(--jv-ink);
}
.pq .pq-num {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-variant-numeric: tabular-nums;
}
.pq .pq-note {
  font-size: 0.82rem;
  color: var(--jv-muted);
}
.pq .pq-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  font-weight: 600;
  font-size: 0.74rem;
  line-height: 1;
  padding: 0.5em 0.75em;
  border-radius: 999px;
  background: var(--jv-white);
  border: 1.5px solid var(--jv-ink);
  white-space: nowrap;
}
.pq .pq-chip svg {
  width: 1.05em;
  height: 1.05em;
}
.pq .pq-chip.sun {
  background: var(--jv-yellow);
}
.pq .pq-chip.mint {
  background: var(--jv-mint);
}
.pq .pq-chip.coral {
  background: var(--jv-salmon);
}
.pq .pq-chip.lav {
  background: var(--jv-lavender);
}
.pq kbd {
  font-weight: 700;
  font-size: 0.78em;
  line-height: 1;
  padding: 0.25em 0.5em;
  border: 1.5px solid var(--jv-ink);
  border-bottom-width: 3px;
  border-radius: 6px;
  background: var(--jv-white);
}

/* top bar */
.pq-top,
.pq-bot,
.pq-side {
  z-index: 1;
}
.pq-top {
  position: fixed;
  top: 14px;
  left: 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 14px;
  white-space: nowrap;
  max-width: calc(100% - 180px);
  animation: pq-hudin 0.45s cubic-bezier(0.2, 1.2, 0.3, 1) both;
}
@keyframes pq-hudin {
  from {
    opacity: 0;
    transform: translateY(-14px);
  }
}
.pq-count {
  font-weight: 800;
  font-size: 1rem;
  white-space: nowrap;
}
.pq-count small {
  font-weight: 600;
  color: var(--jv-muted);
  font-size: 0.85em;
}
.pq-prog {
  display: flex;
  gap: 5px;
  align-items: center;
}
.pq-prog i {
  width: 20px;
  height: 8px;
  border-radius: 99px;
  border: 1.5px solid var(--jv-ink);
  background: var(--jv-white);
}
.pq-prog i.cur {
  width: 34px;
  background: var(--jv-yellow);
}
.pq-prog i.ok {
  background: var(--jv-accent-green);
}
.pq-prog i.bad {
  background: var(--jv-coral);
}
.pq-prog i.skip {
  background: #cfd6df;
}
.pq-prog i.done {
  background: var(--jv-ink);
}
/* a long quiz: the dots give way to the count beside them */
.pq-prog.many i {
  width: 8px;
}
.pq-prog.many i.cur {
  width: 18px;
}
.pq-meta {
  display: flex;
  gap: 6px;
  margin-left: 4px;
  min-width: 0;
}

/* bottom bar */
.pq-bot {
  position: fixed;
  left: 14px;
  right: 14px;
  bottom: 14px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  border-radius: 18px;
  min-height: 66px;
}
.is-host .pq-bot {
  right: 322px;
}
.pq-id {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.pq-who {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}
.pq-who b,
.pq-who .pq-note {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pq-left,
.pq-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.pq-left {
  justify-content: center;
}
.pq-right {
  justify-content: flex-end;
}
.pq-status {
  color: var(--jv-muted);
  font-size: 0.92rem;
}
.pq-status b {
  color: var(--jv-ink);
}
.pq-verdict {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 800;
  font-size: 1.02rem;
  line-height: 1;
  padding: 0.62em 0.8em;
  border: 2px solid var(--jv-ink);
  border-radius: 12px;
  box-shadow: 2px 2px 0 var(--jv-ink);
  max-width: 100%;
  animation: pq-in 0.4s cubic-bezier(0.2, 1.4, 0.3, 1) both;
}
.pq-verdict span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pq-verdict svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
}
.pq-verdict.ok {
  background: var(--jv-mint);
}
.pq-verdict.no {
  background: var(--jv-salmon);
}
.pq-verdict.neutral {
  background: var(--jv-slate);
}
@keyframes pq-in {
  from {
    opacity: 0;
    transform: translateY(22px) rotate(-1.2deg);
  }
}
.pq-score {
  font-weight: 800;
  font-size: 1.05rem;
  white-space: nowrap;
}
.pq-dots i {
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-left: 4px;
  border-radius: 50%;
  background: var(--jv-ink);
  animation: pq-dot 1.1s infinite;
}
.pq-dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.pq-dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes pq-dot {
  0%,
  60%,
  100% {
    opacity: 0.25;
    transform: none;
  }
  30% {
    opacity: 1;
    transform: translateY(-3px);
  }
}

/* host panel */
.pq-side {
  position: fixed;
  top: 74px;
  right: 14px;
  bottom: 14px;
  width: 292px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  padding: 0 6px 6px 0;
  scrollbar-width: none;
}
.pq-side > .pq-glass {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pq-k {
  font-weight: 700;
  font-size: 0.68rem;
  line-height: 1;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--jv-muted);
}
.pq-join {
  background: var(--jv-yellow);
}
.pq-join .pq-k {
  color: var(--jv-ink);
}
.pq-joinrow {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
}
.pq-joincode {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 800;
  font-size: 1.55rem;
  line-height: 1;
  letter-spacing: 0.06em;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.pq-qr {
  width: 84px;
  height: 84px;
  flex: none;
  border: 2px solid var(--jv-ink);
  border-radius: 8px;
  background: #fff;
  padding: 4px;
}
.pq-qr svg {
  width: 100%;
  height: 100%;
}
.pq-big {
  font-weight: 800;
  font-size: 2.5rem;
  line-height: 1;
}
.pq-big small {
  font-size: 0.5em;
  color: var(--jv-muted);
  font-weight: 700;
}
.pq-meter {
  height: 12px;
  border-radius: 99px;
  background: var(--jv-white);
  border: 1.5px solid var(--jv-ink);
  overflow: hidden;
}
.pq-meter i {
  display: block;
  height: 100%;
  width: var(--w, 0%);
  background: var(--jv-accent-green);
  border-right: 1.5px solid var(--jv-ink);
  transition: width 0.4s cubic-bezier(0.2, 0.9, 0.2, 1);
}
.pq-t3 {
  display: grid;
  grid-template-columns: 24px 30px 1fr auto;
  gap: 8px;
  align-items: center;
  font-size: 0.9rem;
}
.pq .pq-t3 .stage-avatar {
  width: 30px;
  height: 30px;
}
.pq-t3 b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pq-t3 .pq-num {
  font-weight: 700;
  font-size: 0.82rem;
}
.pq-rk {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 1.5px solid var(--jv-ink);
  border-radius: 7px;
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 700;
  font-size: 0.72rem;
  line-height: 1;
  background: var(--jv-white);
}
.pq-t3:nth-of-type(1) .pq-rk {
  background: var(--jv-yellow);
}
.pq-t3:nth-of-type(2) .pq-rk {
  background: var(--jv-salmon);
}
.pq-t3:nth-of-type(3) .pq-rk {
  background: var(--jv-mint);
}
.pq-ctl {
  margin-top: auto;
}
.pq-ctl > button,
.pq-ctlrow > button {
  white-space: normal;
  text-align: center;
}
.pq-ctlrow {
  display: grid;
  grid-template-columns: 1.25fr 1fr auto;
  gap: 6px;
}
.pq-ctlrow > button {
  font-size: 0.76rem;
  gap: 0.35em;
  padding: 0.62em 0.5em;
}
.pq-ctlrow svg,
.pq-ctl > button svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
}

/* The bottom bar stays one line high on a wide screen, whatever it has to say. The camera
   frames the stage in what the bars leave free, so a bar that grew a second line for a long
   answer would push the whole room back for that one question. A long answer is cut short
   instead; the full answer is the lit block on the stage. */
@media (min-width: 900px) {
  .pq:not(.is-finale) .pq-bot {
    grid-template-columns: minmax(0, 1fr) fit-content(62%) minmax(0, 1fr);
  }
  @media (max-width: 1060px) {
    /* a narrow window: the name keeps its width and the line in the middle takes the rest */
    .pq:not(.is-finale) .pq-bot {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }
    .pq:not(.is-finale) .pq-id {
      max-width: 34vw;
    }
  }
  .pq:not(.is-finale) .pq-left {
    flex-wrap: nowrap;
    min-width: 0;
  }
  .pq:not(.is-finale) .pq-left > .pq-verdict {
    flex: 0 1 auto;
    min-width: 0;
  }
  .pq:not(.is-finale) .pq-left > .pq-status {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* the count and the climber are short and say what the long answer cannot lose */
  .pq:not(.is-finale) .pq-left > .pq-note,
  .pq:not(.is-finale) .pq-left > .pq-chip {
    flex: none;
    white-space: nowrap;
  }
  /* the host's rank board: the buttons on the right always get the room they need, in one
     row, and share the bar evenly with the name on the left when there is room to spare */
  .pq.is-board.is-host .pq-bot {
    grid-template-columns:
      minmax(0, 1fr) fit-content(56%)
      minmax(max-content, 1fr);
  }
  .is-board.is-host .pq-right {
    flex-wrap: nowrap;
  }
  .is-board.is-host .pq-right > button {
    white-space: nowrap;
  }
}

/* the host's controls, when the rank board carries them in its bottom bar: the panel has
   stepped aside there, so the bar runs the full width */
.is-board.is-host .pq-bot {
  right: 14px;
}
.pq-barctl {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pq-barctl > button {
  font-size: 0.76rem;
  gap: 0.35em;
  padding: 0.62em 0.7em;
  white-space: nowrap;
}
.pq-barctl svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
}
@media (max-width: 1099px) {
  .pq-barctl .pq-ctl-word {
    display: none;
  }
}

/* the rank board and the last screens say less in the top bar */
.is-board .pq-top .pq-note {
  font-weight: 600;
}
.is-board .pq-left {
  gap: 8px;
}

/* the winners' ceremony */
.is-finale .pq-left {
  gap: 8px;
}
.is-finale .pq-right {
  flex-wrap: nowrap;
}
.is-finale .pq-right > * {
  white-space: nowrap;
}
.is-finale .pq-top .pq-note {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
}
.is-finale .pq-side {
  gap: 10px;
}

@media (max-height: 800px) {
  .pq-top3 {
    display: none !important;
  }
}
@media (max-height: 640px) {
  .pq-ctl .pq-note,
  .pq-join > b {
    display: none;
  }
}
@media (max-width: 1240px) {
  .pq-meta .pq-chip:nth-child(2) {
    display: none;
  }
}
@media (max-width: 1060px) {
  .pq-meta .pq-chip.mint {
    display: none;
  }
  .pq-bot {
    grid-template-columns: auto 1fr auto;
  }
  .pq-who .pq-note {
    display: none;
  }
}
@media (max-width: 899px) {
  /* thinner ink and tighter corners on small screens, matching the lighter outline of the blocks */
  .pq-glass {
    border-width: 2px;
    box-shadow: 3px 3px 0 var(--jv-ink);
    border-radius: 13px;
  }
  .pq-top {
    top: 10px;
    left: 10px;
    right: 62px;
    max-width: none;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 11px;
  }
  .pq-count {
    font-size: 0.9rem;
  }
  .pq-prog {
    gap: 4px;
  }
  .pq-prog i {
    width: 11px;
    height: 7px;
  }
  .pq-prog i.cur {
    width: 20px;
  }
  .pq-meta {
    margin: 0;
  }
  .pq-meta .pq-chip:not(.sun) {
    display: none;
  }
  .pq-meta .pq-chip.sun {
    display: block;
    max-width: 30vw;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pq-bot {
    left: 10px;
    right: 10px;
    bottom: 10px;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "id right" "status status";
    gap: 7px 10px;
    padding: 9px 12px;
    min-height: 0;
  }
  .pq-id {
    grid-area: id;
  }
  .pq .pq-id .stage-avatar {
    width: 32px;
    height: 32px;
  }
  .pq-bot .pq-left {
    grid-area: status;
    justify-content: flex-start;
    min-height: 30px;
  }
  .pq-bot .pq-right {
    grid-area: right;
    gap: 6px;
  }
  .pq-verdict {
    font-size: 0.88rem;
    padding: 0.5em 0.65em;
  }
  .pq-status {
    font-size: 0.84rem;
  }
  .pq-score {
    font-size: 0.95rem;
  }
  /* host on a small screen: the result line sits under the top bar, the panel becomes a bottom sheet */
  .is-host .pq-bot {
    top: 58px;
    bottom: auto;
    right: 10px;
    grid-template-columns: 1fr;
    grid-template-areas: "status";
    padding: 7px 11px;
  }
  .is-host .pq-id,
  .is-host .pq-bot .pq-right {
    display: none;
  }
  .pq-side {
    top: auto;
    left: 10px;
    right: 10px;
    bottom: 10px;
    width: auto;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 8px;
    padding: 0;
    overflow: visible;
  }
  .pq-side > .pq-glass {
    flex: 1 1 40%;
    padding: 8px 11px;
    gap: 3px;
  }
  .pq-top3,
  .pq-qr,
  .pq-join > b,
  .pq-join > .pq-k,
  .pq-ansnote,
  .pq-ctl .pq-note,
  .pq-ctl > .pq-k {
    display: none !important;
  }
  .pq-joincode {
    font-size: 1.12rem;
  }
  .pq-big {
    font-size: 1.45rem;
  }
  .pq-meter {
    height: 9px;
  }
  .pq-side > .pq-ctl {
    flex: 1 1 100%;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 7px;
    margin: 0;
  }
  .pq-ctl > button:first-of-type {
    flex: 1 1 100%;
  }
  .pq-ctlrow {
    flex: 1 1 0;
    display: flex;
    gap: 6px;
  }
  .pq-ctlrow > button {
    flex: 1 1 auto;
  }
  /* the host's rank board on a small screen: who leads on one line, the buttons under it */
  .is-board.is-host .pq-bot {
    top: auto;
    bottom: 10px;
    right: 10px;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "status" "right";
    gap: 8px;
  }
  .is-board.is-host .pq-bot .pq-left {
    justify-content: center;
  }
  .is-board.is-host .pq-bot .pq-right {
    display: flex;
    flex-wrap: nowrap;
    justify-content: space-between;
  }
  .is-board.is-host .pq-bot .pq-right > button {
    flex: 1 1 auto;
    white-space: nowrap;
  }
}
/* on a phone the slab itself names the kind of question; the bar keeps the count and the dots */
@media (max-width: 899px) {
  .is-finale .pq-bot,
  .is-finale.is-host .pq-bot {
    top: auto;
    bottom: 10px;
    right: 10px;
    grid-template-columns: 1fr;
    grid-template-areas: "status" "right";
  }
  .is-finale .pq-id {
    display: none;
  }
  .is-finale .pq-bot .pq-right,
  .is-finale.is-host .pq-bot .pq-right {
    display: flex;
    flex-wrap: wrap;
    justify-content: stretch;
  }
  .is-finale .pq-bot .pq-right > * {
    flex: 1;
  }
  .is-finale .pq-bot .pq-left {
    justify-content: center;
  }
  .is-finale .pq-side {
    flex-direction: column;
    flex-wrap: nowrap;
  }
  /* on a phone the host's result line lives in the top bar */
  .is-finale.is-host .pq-bot {
    display: none;
  }
}
@media (max-width: 520px) {
  .pq-meta {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pq-top,
  .pq-verdict {
    animation: none;
  }
}
</style>
