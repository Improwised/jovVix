<template>
  <main ref="page" class="min-h-dvh pb-16 pt-[76px]" :aria-busy="!room">
    <!-- Between two quizzes the room has no top nav: only the way home floats over the stage. -->
    <StageButton
      variant="ghost"
      size="sm"
      to="/"
      data-stage-cover
      class="fixed left-3.5 top-3.5 z-30"
      aria-label="Return to home"
    >
      <Home class="size-[1.15em]" :stroke-width="2.2" />Home
    </StageButton>

    <UtilsConfirmModal
      v-if="closeConfirmOpen"
      modal-title="End this room?"
      modal-message="This will end the room for everyone and disable its join code. Completed quiz results will remain available."
      model-positive-message="End room"
      @confirm-message="confirmClose"
    />

    <div class="stage-wrap">
      <p
        v-if="error"
        data-stage-cover
        role="alert"
        class="mx-auto mb-[18px] flex max-w-[620px] flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-yellow-soft px-[18px] py-3 text-center font-semibold shadow-brutal-sm"
      >
        {{ error }}
        <button type="button" class="room-link" @click="refresh">
          Try again
        </button>
        <NuxtLink v-if="canRejoin" to="/join" class="room-link">
          Join a room
        </NuxtLink>
      </p>

      <!-- What to do stands on the left at full height, so its button is in view without
           scrolling; what the room is and who is in it stand beside it. On a phone the three
           stack: what the room is, what to do, who is here. -->
      <div v-if="room" class="room-grid">
        <header
          data-stage-cover
          class="room-head flex flex-col items-center gap-3 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-[22px] py-[18px] text-center shadow-brutal"
        >
          <StageEyebrow class="!self-center">Quiz room</StageEyebrow>
          <h1
            class="max-w-full break-words font-stage-display text-[clamp(1.5rem,3vw,2.5rem)] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
          >
            {{ heading }}
          </h1>
          <span class="text-jv-muted" role="status" aria-live="polite">
            {{ statusText
            }}<span
              v-if="waiting && room.host_online && !movingToQuiz"
              class="room-dots"
              aria-hidden="true"
              ><i></i><i></i><i></i
            ></span>
          </span>
          <span v-if="room && !closed" class="room-chip bg-jv-yellow">
            Room code
            <b class="font-stage-display tracking-[.04em]">{{ spacedCode }}</b>
          </span>
        </header>

        <!-- the host picks what the room plays next -->
        <section
          v-if="picking"
          data-stage-cover
          class="room-card room-main bg-jv-yellow"
          aria-labelledby="room-next-title"
        >
          <div class="flex flex-col gap-1">
            <span class="room-k">Same room, same players</span>
            <h2 id="room-next-title" class="room-h2">Choose the next quiz</h2>
            <p class="text-[.9rem] text-jv-ink/75">
              Your players and join code come with you. Missed quizzes count as
              zero in the overall score.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2.5">
            <div
              class="room-seg"
              role="group"
              aria-label="Filter by visibility"
            >
              <button
                v-for="option in ['Private', 'Public']"
                :key="option"
                type="button"
                :aria-pressed="option === visibilityFilter"
                @click="visibilityFilter = option"
              >
                {{ option }}
              </button>
            </div>
            <input
              v-model="quizSearch"
              type="search"
              class="room-find"
              aria-label="Search quizzes"
              placeholder="Search quizzes"
              autocomplete="off"
            />
          </div>

          <ul
            class="room-quizzes"
            role="listbox"
            aria-label="Choose the next quiz"
          >
            <li v-for="quiz in quizOptions" :key="quiz.value" role="none">
              <button
                type="button"
                role="option"
                class="room-quiz"
                :aria-selected="selected === quiz.value"
                :disabled="busy"
                @click="selected = quiz.value"
              >
                <span class="room-tick" aria-hidden="true">
                  <Check :stroke-width="3.2" />
                </span>
                <b>{{ quiz.label }}</b>
                <small v-if="quiz.badge">{{ quiz.badge }}</small>
              </button>
            </li>
            <li v-if="!quizOptions.length" class="room-empty">
              {{ emptyText }}
              <button
                v-if="
                  choicesLoaded &&
                  visibilityFilter === 'Private' &&
                  !quizSearch.trim()
                "
                type="button"
                class="room-link"
                @click="visibilityFilter = 'Public'"
              >
                Browse public quizzes
              </button>
            </li>
          </ul>

          <StageButton
            variant="mint"
            class="w-full"
            :disabled="busy || !selected"
            @click="next"
          >
            {{ launching ? "Getting the lobby ready…" : "Continue to lobby" }}
            <ArrowRight class="size-[1.1em]" :stroke-width="2.4" />
          </StageButton>

          <div class="room-acts">
            <StageButton
              v-if="resultsUrl"
              variant="ghost"
              size="sm"
              :to="resultsUrl"
            >
              <BarChart3 :stroke-width="2.4" />Quiz results
            </StageButton>
            <StageButton
              variant="ghost"
              size="sm"
              :disabled="busy"
              @click="close"
            >
              <Flag :stroke-width="2.4" />End room
            </StageButton>
          </div>
        </section>

        <!-- the room is over: where its results live -->
        <section
          v-else-if="closed"
          data-stage-cover
          class="room-card room-main bg-jv-yellow"
          aria-labelledby="room-over-title"
        >
          <div class="flex flex-col gap-1">
            <span class="room-k">Room complete</span>
            <h2 id="room-over-title" class="room-h2">
              The final scores are in
            </h2>
            <p class="text-[.9rem] text-jv-ink/75">
              The join code no longer works. Every quiz played in this room
              keeps its results.
            </p>
          </div>
          <StageButton :to="`/room/report/${room.id}`" class="w-full">
            <BarChart3 class="size-[1.1em]" :stroke-width="2.4" />
            Full room report
          </StageButton>
          <div class="room-acts">
            <StageButton variant="ghost" size="sm" to="/join">
              Join another quiz<ArrowRight :stroke-width="2.4" />
            </StageButton>
          </div>
        </section>

        <!-- a player, or a host whose quiz is being set up, waits here -->
        <section
          v-else
          data-stage-cover
          class="room-card room-main bg-jv-yellow"
          aria-label="Your place in the room"
        >
          <div class="flex max-w-full flex-wrap items-center gap-3">
            <StageAvatar :color="myColor" size="lg" />
            <div class="flex min-w-0 flex-col gap-0.5">
              <span class="text-[.82rem] text-jv-ink/70">
                {{ room.is_host ? "Hosting" : "Your seat is saved" }}
              </span>
              <h2 class="room-h2 break-words">
                {{ room.is_host ? "This room" : "Stay for the next quiz" }}
              </h2>
            </div>
          </div>
          <span
            class="room-chip"
            :class="room.host_online ? 'bg-jv-mint' : 'bg-jv-white'"
          >
            <Radio v-if="room.host_online" :stroke-width="2.4" />
            <WifiOff v-else :stroke-width="2.4" />
            {{ room.host_online ? "Host is here" : "Host is away" }}
          </span>
          <div class="room-acts">
            <StageButton
              v-if="resultsUrl"
              variant="ghost"
              size="sm"
              :to="resultsUrl"
            >
              <BarChart3 :stroke-width="2.4" />Quiz results
            </StageButton>
            <StageButton
              v-if="!room.is_host"
              variant="ghost"
              size="sm"
              :disabled="busy"
              @click="leave"
            >
              <LogOut :stroke-width="2.4" />Leave room
            </StageButton>
          </div>
        </section>

        <!-- who is in the room; once it is over, how the room finished -->
        <section
          v-if="closed"
          data-stage-cover
          class="room-card room-side bg-jv-white"
          aria-labelledby="room-final-title"
        >
          <div class="flex flex-col gap-1">
            <h2 id="room-final-title" class="room-h2">Final room standings</h2>
            <p v-if="report" class="text-[.9rem] text-jv-muted">
              Total points across {{ report.quizzes.length }} completed
              {{ report.quizzes.length === 1 ? "quiz" : "quizzes" }}. Missed
              quizzes add zero points.
            </p>
          </div>
          <p v-if="reportPending" class="text-jv-muted" role="status">
            Loading the standings…
          </p>
          <p v-else-if="reportError" role="alert" class="font-semibold">
            Could not load the standings.
            <button type="button" class="room-link" @click="loadReport">
              Try again
            </button>
          </p>
          <ol v-else-if="standings.length" class="room-ranks">
            <li
              v-for="player in standings"
              :key="player.key"
              :class="[
                player.rank <= 3 ? 'p' + player.rank : '',
                { you: player.you },
              ]"
            >
              <span class="room-rk">{{ player.rank }}</span>
              <StageAvatar :color="player.color" />
              <b>
                {{ player.name }}
                <span v-if="player.you" class="room-you">You</span>
              </b>
              <span class="font-stage-display font-semibold tabular-nums">
                {{ player.score.toLocaleString() }}
              </span>
            </li>
          </ol>
          <p v-else class="text-jv-muted">
            No player scores were recorded in this room.
          </p>
        </section>
        <StageParticipants
          v-else
          data-stage-cover
          class="room-side"
          :players="players"
          :count="players.length"
          :max="30"
          empty-text="Nobody else is connected right now."
        />
      </div>

      <p
        v-else-if="!error"
        data-stage-cover
        class="mx-auto w-fit rounded-full border-2 border-jv-ink bg-jv-white px-5 py-2.5 font-semibold shadow-brutal-sm"
        role="status"
      >
        Connecting to your room…
      </p>
    </div>
  </main>
</template>

<script setup>
import {
  ArrowRight,
  BarChart3,
  Check,
  Flag,
  Home,
  LogOut,
  Radio,
  WifiOff,
} from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import StageParticipants from "@/components/landing/stage/StageParticipants.vue";
import { useStage, useStageCover, useStageUi } from "@/composables/useStage";
import { avatarColorFor } from "@/lib/stage/avatar";
import { useRoom } from "~~/composables/useRoom";

/* The room between two quizzes, on the 3D stage: the same room the players just played in,
   with everyone who is still connected in the seats. The host picks the next quiz here; a
   player waits and is taken to its lobby the moment the host starts it; once the host ends
   the room, the page shows how the room finished. Built from the lobby's own parts
   (StageParticipants, StageAvatar, StageButton), so it reads as the lobby it leads to.
   The page that shows it must use the "stage" layout. */
const props = defineProps({
  roomId: { type: String, required: true },
});

const {
  room,
  onlineMembers,
  choicesLoaded,
  quizSearch,
  visibilityFilter,
  quizOptions,
  selected,
  error,
  canRejoin,
  busy,
  launching,
  movingToQuiz,
  refresh,
  next,
  leave,
  closeConfirmOpen,
  close,
  confirmClose,
} = useRoom({ roomId: props.roomId, standalone: true, withQuizzes: true });

const closed = computed(() => room.value?.phase === "closed");
const picking = computed(
  () => !!room.value?.is_host && room.value.phase === "results"
);
const waiting = computed(() => !!room.value && !closed.value && !picking.value);

const heading = computed(() => {
  if (!room.value) return "Quiz room";
  if (closed.value) return "Thanks for playing!";
  if (room.value.is_host) return "One more round?";
  return room.value.host_online
    ? "A new challenge is on its way!"
    : "Saving your spot.";
});
const statusText = computed(() => {
  const r = room.value;
  if (!r) return error.value ? "" : "Connecting to your room…";
  if (closed.value)
    return "The room has ended. Review the final standings and the quizzes played.";
  if (movingToQuiz.value)
    return `The host selected ${movingToQuiz.value}. Moving to the lobby…`;
  if (picking.value)
    return "Pick the next quiz. Your crew and join code come with you.";
  if (r.is_host) return "Getting the lobby ready…";
  return r.host_online
    ? "Waiting for the host to choose the next quiz"
    : "The host is disconnected. Waiting for them to return.";
});
const spacedCode = computed(() => {
  const text = String(room.value?.code || "");
  return text.length === 6 ? `${text.slice(0, 3)} ${text.slice(3)}` : text;
});
const emptyText = computed(() => {
  if (!choicesLoaded.value) return "Loading quizzes…";
  if (quizSearch.value.trim()) return "No quizzes match your search.";
  return `No ${visibilityFilter.value.toLowerCase()} quizzes are available to host.`;
});
/* the results of the quiz the room has just finished */
const resultsUrl = computed(() => {
  const r = room.value;
  if (!r || r.phase !== "results") return "";
  if (r.is_host)
    return r.session_id ? `/admin/scoreboard?aqi=${r.session_id}` : "";
  return r.user_played_quiz
    ? `/join/${encodeURIComponent(r.username)}/scoreboard?user_played_quiz=${r.user_played_quiz}`
    : "";
});

const players = computed(() =>
  onlineMembers.value.map((member, index) => ({
    id: member.name + ":" + index,
    name: member.name,
    color: avatarColorFor(member.name),
  }))
);
const myColor = computed(() =>
  avatarColorFor(room.value?.player_name || room.value?.username || "you")
);

/* how the room finished, once it has */
const { apiUrl } = useRuntimeConfig().public;
const report = ref(null);
const reportPending = ref(false);
const reportError = ref(false);
const loadReport = async () => {
  if (reportPending.value) return;
  reportPending.value = true;
  reportError.value = false;
  try {
    const response = await $fetch(`${apiUrl}/rooms/${room.value.id}/report`, {
      credentials: "include",
    });
    report.value = response?.data || null;
  } catch {
    reportError.value = true;
  } finally {
    reportPending.value = false;
  }
};
watch(closed, (over) => over && !report.value && loadReport(), {
  immediate: true,
});
const standings = computed(() =>
  (report.value?.standings || []).map((player, index) => ({
    key: (player.username || player.name) + ":" + index,
    name: player.name || "Player",
    color: avatarColorFor(player.name || player.username),
    score: Number(player.score) || 0,
    rank: Number(player.rank) || index + 1,
    you: !!report.value?.username && player.username === report.value.username,
  }))
);

/* the stage behind the page: the lobby's view of the room, with everyone connected seated */
const stage = useStage();
const stageUi = useStageUi();
const page = ref(null);
useStageCover(page);
stageUi.value.plain = false;
watch(
  () => (closed.value ? 0 : onlineMembers.value.length),
  (count) => {
    if (import.meta.client) stage.players = count;
  },
  { immediate: true }
);
onMounted(() => {
  stage.route = "lobby";
});
onBeforeUnmount(() => {
  stage.players = 0;
});
</script>

<style scoped>
.room-grid {
  display: grid;
  grid-template-columns: minmax(320px, 460px) minmax(0, 1fr);
  grid-template-areas: "main head" "main side";
  grid-template-rows: auto 1fr;
  align-items: start;
  gap: 18px;
}
.room-main {
  grid-area: main;
}
.room-head {
  grid-area: head;
}
.room-side {
  grid-area: side;
}
@media (max-width: 860px) {
  .room-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "head" "main" "side";
    grid-template-rows: auto;
  }
}
.room-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
  padding: clamp(18px, 2.4vw, 28px);
  border: 2.5px solid var(--jv-ink);
  border-radius: 14px;
  box-shadow: var(--shadow-brutal, 4px 4px 0 var(--jv-ink));
}
.room-k {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--jv-ink) 70%, transparent);
}
.room-h2 {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-size: 1.3rem;
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.01em;
  color: var(--jv-ink);
}
.room-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  padding: 0.5em 0.75em;
  border: 1.5px solid var(--jv-ink);
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  color: var(--jv-ink);
}
.room-chip svg {
  width: 1.1em;
  height: 1.1em;
}
.room-link {
  cursor: pointer;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.room-acts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.room-acts :deep(svg) {
  width: 1.1em;
  height: 1.1em;
}

/* the picker */
.room-seg {
  display: inline-flex;
  padding: 3px;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
  background: var(--jv-white);
}
.room-seg button {
  cursor: pointer;
  padding: 0.5em 0.9em;
  border-radius: 7px;
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1;
  color: var(--jv-ink);
}
.room-seg button[aria-pressed="true"] {
  background: var(--jv-ink);
  color: var(--jv-white);
}
.room-find {
  flex: 1 1 150px;
  min-width: 0;
  padding: 0.55em 0.8em;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
  background: var(--jv-white);
  font-size: 0.9rem;
  color: var(--jv-ink);
}
.room-find:focus-visible,
.room-seg button:focus-visible,
.room-quiz:focus-visible {
  outline: 3px solid var(--jv-coral);
  outline-offset: 2px;
}
.room-quizzes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-height: max(150px, calc(100dvh - 520px));
  margin: 0;
  padding: 2px 6px 6px 2px;
  list-style: none;
  overflow-y: auto;
  scrollbar-width: thin;
}
.room-quiz {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 2px solid var(--jv-ink);
  border-radius: 12px;
  background: var(--jv-white);
  text-align: left;
  color: var(--jv-ink);
  cursor: pointer;
  box-shadow: 0 3px 0 var(--jv-ink);
  transition:
    transform 0.08s,
    box-shadow 0.08s;
}
.room-quiz:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 1px 0 var(--jv-ink);
}
.room-quiz:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.room-quiz b {
  font-weight: 600;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.room-quiz small {
  font-size: 0.76rem;
  white-space: nowrap;
  color: var(--jv-muted);
}
.room-tick {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 2px solid var(--jv-ink);
  border-radius: 7px;
  background: var(--jv-white);
}
.room-tick svg {
  width: 13px;
  height: 13px;
  opacity: 0;
}
.room-quiz[aria-selected="true"] {
  background: var(--jv-mint);
}
.room-quiz[aria-selected="true"] .room-tick svg {
  opacity: 1;
}
.room-empty {
  padding: 14px 4px;
  color: color-mix(in srgb, var(--jv-ink) 75%, transparent);
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
}

/* how the room finished: one ruled list, the top three in the podium's colours */
.room-ranks {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: min(52vh, 460px);
  margin: 0;
  padding: 0 6px 0 0;
  list-style: none;
  overflow-y: auto;
  scrollbar-width: thin;
}
.room-ranks li {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--jv-ink) 14%, transparent);
}
.room-ranks li:last-child {
  border-bottom: 0;
}
.room-ranks li.p1,
.room-ranks li.p2,
.room-ranks li.p3 {
  margin-bottom: 6px;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
}
.room-ranks li.p1 {
  background: var(--jv-yellow);
}
.room-ranks li.p2 {
  background: var(--jv-salmon);
}
.room-ranks li.p3 {
  background: #a5e6c4;
}
.room-ranks b {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.room-rk {
  display: grid;
  place-items: center;
  min-width: 26px;
  height: 26px;
  padding: 0 5px;
  border: 2px solid var(--jv-ink);
  border-radius: 8px;
  background: var(--jv-white);
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-size: 0.74rem;
  font-weight: 700;
}
.room-you {
  padding: 0.3em 0.6em;
  border: 1.5px solid var(--jv-ink);
  border-radius: 999px;
  background: var(--jv-yellow);
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  line-height: 1;
  text-transform: uppercase;
}

.room-dots {
  display: inline-flex;
  gap: 3px;
  margin-left: 5px;
}
.room-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  animation: room-dot 1.2s infinite ease-in-out;
}
.room-dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.room-dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes room-dot {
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
@media (prefers-reduced-motion: reduce) {
  .room-dots i {
    animation: none;
  }
  .room-quiz {
    transition: none;
  }
}
</style>
