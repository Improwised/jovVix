<template>
  <main
    ref="page"
    class="min-h-dvh pb-20 pt-[104px]"
    :class="{ 'host-lobby--stage': !stageUi.noGl }"
    :aria-busy="connecting"
  >
    <!-- The lobby has no top nav: a way home, the presenter switch and the sound switch
         float over the stage. -->
    <StageButton
      to="/"
      variant="ghost"
      size="sm"
      data-stage-cover
      class="fixed left-3.5 top-3.5 z-30"
    >
      <Home class="size-[1.15em]" :stroke-width="2" />
      Home
    </StageButton>
    <div class="fixed right-3.5 top-3.5 z-30 flex items-center gap-2.5">
      <!-- Present: the bar steps aside and the board fills the view, for a projector. -->
      <StageButton
        v-if="showBar"
        variant="ghost"
        size="sm"
        data-stage-cover
        class="host-lobby-staged"
        :aria-pressed="presenting"
        @click="togglePresent"
      >
        <Minimize2 v-if="presenting" class="size-[1.15em]" :stroke-width="2" />
        <Presentation v-else class="size-[1.15em]" :stroke-width="2" />
        {{ presenting ? "Exit present" : "Present" }}
      </StageButton>
      <StageButton
        variant="ghost"
        size="sm"
        data-stage-cover
        :aria-label="music ? 'Mute music' : 'Unmute music'"
        :aria-pressed="music"
        @click="toggleMusic"
      >
        <Volume2 v-if="music" class="size-[1.15em]" :stroke-width="2" />
        <VolumeX v-else class="size-[1.15em]" :stroke-width="2" />
      </StageButton>
    </div>

    <!-- On the stage (a wide window with WebGL) the page says each thing once: the board
         carries the join address, the code and the QR, the players stand under it, and
         all that is left for the page is one bar along the bottom. -->
    <div
      v-if="showBar"
      v-show="!presenting"
      ref="bar"
      class="host-lobby-staged fixed inset-x-4 bottom-4 z-30 mx-auto max-w-[1180px]"
    >
      <!-- The host's name is taken in this room: pick another one to play. -->
      <QuizHostNameForm
        v-if="hostNameError"
        v-model="requestedHostName"
        data-stage-cover
        class="absolute bottom-full right-0 mb-3 max-w-[360px] shadow-brutal"
        :error="hostNameError"
        :suggestions="hostNameSuggestions"
        :pending="participationPending"
        @retry="retryName"
        @cancel="cancelName"
      />
      <!-- Everyone by name. On the stage a player's name shows when the host points at them.
           TODO(host lobby): let the host remove a player from the room here (and by picking
           the player's ball on the stage). It needs a server endpoint that drops the player
           from the session roster and closes their socket, so it is left for later. -->
      <div
        v-else-if="listOpen"
        id="host-lobby-players"
        data-stage-cover
        class="absolute bottom-full right-0 mb-3 w-[min(460px,100%)] overflow-hidden rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white shadow-brutal"
      >
        <!-- The part that scrolls has no background of its own: a painted scrolling box
             can blank the stage's canvas around it in Chrome. -->
        <div class="max-h-[min(60dvh,520px)] overflow-y-auto">
          <StageParticipants
            class="!rounded-none !border-0 !bg-transparent !shadow-none"
            :players="players"
            :count="playerCount"
            :max="60"
          />
        </div>
      </div>
      <QuizHostElsewhere
        v-if="elsewhere"
        data-stage-cover
        class="mx-auto max-w-[760px]"
        @retry="emit('retry')"
      />
      <form
        v-else
        data-stage-cover
        class="flex items-center gap-x-4 gap-y-2 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white py-2.5 pl-[18px] pr-3 shadow-brutal"
        aria-label="Start the quiz"
        @submit.prevent="start"
      >
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <h1
            class="truncate font-stage-display text-[1.02rem] font-bold leading-[1.15] tracking-[-0.01em] text-jv-ink"
          >
            {{ title }}
          </h1>
          <span class="truncate text-[.8rem] text-jv-muted" role="status">
            {{ startHint }}
          </span>
        </div>
        <div class="flex items-center gap-2">
          <StageButton
            variant="ghost"
            size="sm"
            type="button"
            :disabled="!code"
            @click="copy(code)"
          >
            <Copy class="size-[1.15em]" :stroke-width="2" />
            Copy code
          </StageButton>
          <StageButton
            variant="ghost"
            size="sm"
            type="button"
            :disabled="!code"
            @click="copy(joinUrlWithCode)"
          >
            <Link class="size-[1.15em]" :stroke-width="2" />
            Copy link
          </StageButton>
          <StageButton
            variant="ghost"
            size="sm"
            type="button"
            aria-label="Enlarge QR for easy scan"
            title="Enlarge QR for easy scan"
            :disabled="!code"
            @click="qrOverlay?.open()"
          >
            <Maximize2 class="size-[1.15em]" :stroke-width="2" />
            QR
          </StageButton>
        </div>
        <span class="h-9 w-0.5 rounded-full bg-jv-ink/15" aria-hidden="true" />
        <StageButton
          variant="ghost"
          size="sm"
          type="button"
          class="tabular-nums"
          aria-controls="host-lobby-players"
          :aria-expanded="listOpen"
          :aria-label="`${playerCount} in the room. Show the players`"
          @click="listOpen = !listOpen"
        >
          <Users class="size-[1.15em]" :stroke-width="2" />
          {{ playerCount }}
        </StageButton>
        <label
          v-if="allowHostParticipation"
          class="flex cursor-pointer items-center gap-2 whitespace-nowrap text-[.82rem] font-semibold text-jv-ink has-[:disabled]:cursor-wait"
        >
          <input
            type="checkbox"
            class="size-auto accent-jv-coral"
            :checked="hostParticipates"
            :disabled="participationPending"
            @change="changeParticipation"
          />
          I want to play too
        </label>
        <!-- The one yellow thing on the bar, and only once somebody is in the room. -->
        <StageButton
          type="submit"
          :variant="canStart || starting ? 'sun' : 'ghost'"
          :disabled="!canStart"
        >
          {{ starting ? "Starting" : "Start quiz" }}
          <Play class="size-[1.15em]" :stroke-width="2" />
        </StageButton>
      </form>
    </div>

    <!-- Present: only what the host still needs stays on screen. -->
    <div
      v-if="showBar"
      v-show="presenting"
      data-stage-cover
      class="fixed bottom-5 left-1/2 z-30 flex max-w-[calc(100%-28px)] -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-[18px] py-3 shadow-brutal"
    >
      <span
        class="inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-mint px-[.75em] py-[.5em] text-[.74rem] font-semibold tabular-nums leading-none text-jv-ink"
        role="status"
      >
        {{ playerCount }} in the room
      </span>
      <StageButton type="button" :disabled="!canStart" @click="start">
        {{ starting ? "Starting" : "Start quiz" }}
        <Play class="size-[1.15em]" :stroke-width="2" />
      </StageButton>
      <StageButton variant="ghost" type="button" @click="togglePresent">
        Exit present
      </StageButton>
    </div>

    <!-- On a small window, or without WebGL, it is the design's own flat lobby: the heading
         on top, the code and the QR in the card, the participants beside or below it. -->
    <div
      v-if="showFlat"
      class="host-lobby-flat stage-wrap grid grid-cols-[minmax(280px,380px)_1fr] items-start gap-x-[18px] gap-y-6 max-[860px]:grid-cols-1"
    >
      <header
        data-stage-cover
        class="col-span-full flex w-full max-w-[560px] flex-col items-center gap-3 justify-self-center rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-[22px] py-[18px] text-center shadow-brutal"
      >
        <StageEyebrow class="!self-center">Quiz lobby</StageEyebrow>
        <h1
          class="max-w-full break-words font-stage-display text-[clamp(1.6rem,3.6vw,2.9rem)] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
        >
          {{ title }}
        </h1>
        <span class="text-jv-muted" role="status">{{ statusText }}</span>
      </header>

      <QuizHostElsewhere
        v-if="elsewhere"
        data-stage-cover
        class="col-span-full w-full max-w-[560px] justify-self-center"
        @retry="emit('retry')"
      />
      <form
        v-else
        data-stage-cover
        class="flex min-w-0 flex-col items-start gap-3.5 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-yellow p-[clamp(18px,2.4vw,28px)] shadow-brutal"
        aria-label="Start the quiz"
        @submit.prevent="start"
      >
        <span
          class="inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-yellow px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink"
        >
          Ready, steady, go
        </span>

        <div class="flex max-w-full flex-col gap-1">
          <span class="text-[.82rem] text-jv-muted">Join at</span>
          <div class="flex flex-wrap items-center gap-3">
            <b class="min-w-0 [overflow-wrap:anywhere]">{{ displayUrl }}</b>
            <StageButton
              variant="ghost"
              size="sm"
              type="button"
              @click="copy(joinUrlWithCode)"
            >
              <Copy class="size-[1.15em]" :stroke-width="2" />
              Copy
            </StageButton>
          </div>
        </div>

        <div class="flex max-w-full flex-col gap-1">
          <span class="text-[.82rem] text-jv-muted">Quiz code</span>
          <div class="flex flex-wrap items-center gap-3">
            <span
              class="font-stage-display text-[clamp(2.2rem,6vw,3.4rem)] font-extrabold leading-none tracking-[.12em] tabular-nums text-jv-ink"
              :aria-label="code ? `Quiz code ${code}` : 'Quiz code loading'"
            >
              {{ code ? `${code.slice(0, 3)} ${code.slice(3)}` : "--- ---" }}
            </span>
            <StageButton
              variant="ghost"
              size="sm"
              type="button"
              :disabled="!code"
              @click="copy(code)"
            >
              <Copy class="size-[1.15em]" :stroke-width="2" />
              Copy
            </StageButton>
          </div>
        </div>

        <div
          class="size-[168px] rounded-xl border-[2.5px] border-jv-ink bg-white p-2.5 [&_svg]:size-full"
        >
          <QrCode
            v-if="code"
            :scan-u-r-l="joinUrl"
            :quiz-code="code"
            :size="143"
          />
        </div>
        <StageButton
          variant="ghost"
          size="sm"
          type="button"
          :disabled="!code"
          @click="qrOverlay?.open()"
        >
          <Maximize2 class="size-[1.15em]" :stroke-width="2" />
          Enlarge QR for easy scan
        </StageButton>

        <StageButton type="submit" class="self-stretch" :disabled="!canStart">
          {{ starting ? "Starting" : "Start quiz" }}
          <Play class="size-[1.15em]" :stroke-width="2" />
        </StageButton>
        <span class="text-[.82rem] text-jv-muted" role="status">
          {{ startHint }}
        </span>

        <label
          v-if="allowHostParticipation"
          class="flex cursor-pointer flex-wrap items-center gap-3 text-[.82rem] text-jv-muted has-[:disabled]:cursor-wait"
        >
          <input
            type="checkbox"
            class="size-auto accent-jv-coral"
            :checked="hostParticipates"
            :disabled="participationPending"
            @change="changeParticipation"
          />
          I want to play too
        </label>

        <QuizHostNameForm
          v-if="hostNameError"
          v-model="requestedHostName"
          :error="hostNameError"
          :suggestions="hostNameSuggestions"
          :pending="participationPending"
          @retry="retryName"
          @cancel="cancelName"
        />
      </form>

      <StageParticipants
        data-stage-cover
        :players="players"
        :count="playerCount"
        :max="60"
      />
    </div>

    <!-- The stage paints the QR onto its board from this canvas. -->
    <div ref="qrSource" class="hidden" aria-hidden="true">
      <QrcodeVue
        v-if="code"
        :value="joinUrlWithCode"
        :size="512"
        level="H"
        render-as="canvas"
      />
    </div>
    <QrFullscreenOverlay ref="qrOverlay" :join-url="joinUrl" :code="code" />
  </main>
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
import { useNuxtApp } from "nuxt/app";
import { storeToRefs } from "pinia";
import { usePush } from "notivue";
import QrcodeVue from "qrcode.vue";
import {
  Copy,
  Home,
  Link,
  Maximize2,
  Minimize2,
  Play,
  Presentation,
  Users,
  Volume2,
  VolumeX,
} from "lucide-vue-next";
import QuizHostNameForm from "@/components/Quiz/HostNameForm.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import StageParticipants from "@/components/landing/stage/StageParticipants.vue";
import { useStage, useStageCover, useStageUi } from "@/composables/useStage";
import { useKeyboardShortcuts } from "~~/composables/useKeyboardShortcuts";
import usecopyToClipboard from "~~/composables/copy_to_clipboard";
import { avatarColorFor } from "@/lib/stage/avatar";
import { useInvitationCodeStore } from "~/store/invitationcode";
import { useListUserstore } from "~/store/userlist";
import { useStageSound } from "~~/composables/useStageSound";

// The lobby the host waits in, whatever started the session: a quiz from the host studio,
// a public quiz hosted by a guest, the next quiz of a room, or a resumed session. It sits on
// the 3D stage, so the page that shows it must use the "stage" layout and set the stage's
// route to "host". Players have their own lobby in Quiz/PlayerLobby.vue.
//
// On the stage the lobby is built in depth, and each thing is said once. The camera stands
// on the stage as it does on the home page. From the back: a wall, the board hanging in
// front of it on two ropes (join address, code, QR), the players in rows under the board,
// each wearing a name, and this page's one bar on the glass. A small window, or a browser
// without WebGL, gets the flat lobby instead.
//
// The room's code and the list of players come from the invitation-code and user-list
// stores, which the host's socket handler fills.
const props = defineProps({
  // The latest socket message for the host.
  data: { type: Object, default: () => ({}) },
  quizTitle: { type: String, default: "" },
  // True until the room has answered: same screen, no code and nobody seated yet.
  connecting: { type: Boolean, default: false },
  // Another tab already hosts this quiz: the room cannot open here.
  elsewhere: { type: Boolean, default: false },
  // "I want to play too" is offered for public quizzes only.
  allowHostParticipation: { type: Boolean, default: false },
  hostParticipates: { type: Boolean, default: false },
  hostName: { type: String, default: "Host" },
  hostUserId: { type: String, default: "" },
  participationPending: { type: Boolean, default: false },
  hostNameError: { type: String, default: "" },
  hostNameSuggestions: { type: Array, default: () => [] },
});
const emit = defineEmits([
  "startQuiz",
  "retry",
  "updateHostParticipation",
  "retryHostParticipation",
  "cancelHostName",
]);

const HOST_COLOR = "#fde047";
// The window the stage's lobby needs. Keep it in step with the media query in <style>.
const STAGED = "(min-width: 1024px) and (min-height: 600px)";
// How long the screen takes to go off before the room is told to start.
const GO_MS = 800;
// ...and when in that time it starts to go off (the scene's own timing).
const GO_LIFT = 0.12;

const app = useNuxtApp();
const toast = usePush();
const stage = useStage();
const stageUi = useStageUi();
// No 3D player may sit half behind one of this page's cards.
const page = ref(null);
const { refresh: refreshCover } = useStageCover(page);
const { baseUrl } = useRuntimeConfig().public;
const { invitationCode } = storeToRefs(useInvitationCodeStore());
const listUserStore = useListUserstore();
const { listUsers } = storeToRefs(listUserStore);

const title = computed(
  () =>
    props.quizTitle ||
    props.data?.quizTitle ||
    props.data?.title ||
    props.data?.data?.quizTitle ||
    "Live Quiz"
);
// Which lobby is shown. Until the page has hydrated both are in the markup and the
// stylesheet picks one, so the server's HTML is right for any window.
const hydrated = ref(false);
const wide = ref(false);
const staged = computed(() => !stageUi.value.noGl && wide.value);
const showBar = computed(
  () => !stageUi.value.noGl && (!hydrated.value || wide.value)
);
const showFlat = computed(() => !hydrated.value || !staged.value);

const statusText = computed(() =>
  props.elsewhere
    ? "Open in another tab"
    : props.connecting
      ? "Opening the room..."
      : "Share the code with players. The quiz starts when you are ready."
);

// Where players join. The QR and the Copy button carry the code along.
const code = computed(() =>
  props.connecting || invitationCode.value == null
    ? ""
    : String(invitationCode.value)
);
const joinUrl = computed(() => `${baseUrl}/join`);
const joinUrlWithCode = computed(() => `${joinUrl.value}?code=${code.value}`);
const displayUrl = computed(() => joinUrl.value.replace(/^https?:\/\//, ""));
const qrOverlay = ref(null);

// Everyone in the room. The server's roster can still contain the host after a reconnect
// or a toggle; the participation choice decides whether the host is shown, and first.
const others = computed(() =>
  props.connecting
    ? []
    : listUsers.value.filter(
        (user) => !props.hostUserId || user.UserId !== props.hostUserId
      )
);
const players = computed(() => {
  const list = others.value.map((user, index) => {
    const name = user?.UserName || user?.name || "Player";
    return {
      id: `player:${user?.UserId || name || index}`,
      name,
      color: avatarColorFor(name),
    };
  });
  if (!props.hostParticipates || props.connecting) return list;
  return [
    {
      id: "host",
      name: props.hostName || "Host",
      color: HOST_COLOR,
      host: true,
    },
    ...list,
  ];
});
const playerCount = computed(() => players.value.length);

// Sound. This screen is the room's speaker, so the music is on until the host says otherwise,
// and the band grows with the room. The stage makes its own sounds (the board, each landing);
// without the stage the page makes the two that matter.
const {
  on: music,
  toggle: toggleMusic,
  cue,
  go: fanfare,
  resume: resumeMusic,
} = useStageSound({ music: true, players: playerCount, defaultOn: true });
const copy = (text) => {
  usecopyToClipboard(text);
  cue("tick");
};
// The quiz needs at least one connected player besides the host.
const otherPlayerCount = computed(
  () => others.value.filter((user) => user.IsAlive !== false).length
);

// On the stage one ball sits down for every player, wearing the chip's colour and name.
watch(
  players,
  (list) => {
    stage.roster = list.map((player) => ({
      key: player.id,
      name: player.name,
      color: player.color,
      host: player.host === true,
    }));
    stage.players = list.length;
  },
  { immediate: true }
);

// Starting: the Start button and the Enter key both end up here.
const starting = ref(false);
let startTimer = null;
let goTimer = null;
const canStart = computed(
  () =>
    !props.connecting &&
    !props.participationPending &&
    !starting.value &&
    otherPlayerCount.value > 0
);
const startHint = computed(() => {
  if (props.connecting) return "Opening the room...";
  if (starting.value) return "Starting. The countdown is next.";
  // Another tab in this browser joins as the host, so point to a phone.
  if (!otherPlayerCount.value)
    return "Waiting for a player to join. Trying it alone? Scan the QR with your phone.";
  return `${playerCount.value} in the room. Press Enter to start.`;
});
const start = () => {
  if (!canStart.value) return;
  starting.value = true;
  listOpen.value = false;
  // On the stage the screen goes off before the room starts: no message of its own, the
  // countdown that follows is the one "get ready" everybody sees.
  stage.go();
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = staged.value && !still ? GO_MS : 0;
  // The chord lands as the screen goes off.
  fanfare(wait ? GO_LIFT : 0.25);
  goTimer = setTimeout(() => emit("startQuiz"), wait);
  // The room answers with the first question. If it refuses instead (the page shows why),
  // the lobby is ready again and the board comes back down.
  startTimer = setTimeout(() => {
    starting.value = false;
    stage.board({ go: false });
    resumeMusic();
  }, wait + 5000);
};
useKeyboardShortcuts({ onEnter: start });

// The list of names behind the bar's player count.
const listOpen = ref(false);
const bar = ref(null);
const closeListOutside = (event) => {
  if (listOpen.value && bar.value && !bar.value.contains(event.target))
    listOpen.value = false;
};

// "I want to play too": the page talks to the server; a taken name comes back as an error.
const requestedHostName = ref("");
const changeParticipation = (event) => {
  const enabled = event.target.checked;
  // The box follows the server's answer, not the click.
  event.target.checked = props.hostParticipates;
  emit("updateHostParticipation", enabled);
};
const retryName = () => {
  if (!requestedHostName.value.trim()) return;
  emit("retryHostParticipation", requestedHostName.value);
};
const cancelName = () => {
  requestedHostName.value = "";
  emit("cancelHostName");
};
watch(
  () => props.hostNameError,
  (error) => {
    if (error && !requestedHostName.value)
      requestedHostName.value = props.hostName;
    if (!error && props.hostParticipates) requestedHostName.value = "";
  }
);

watch(
  () => props.data,
  (message) => {
    if (message?.status == app.$Fail) toast.error(message.data);
  },
  { deep: true, immediate: true }
);

// The stage's board shows the address, the code and the QR when the window has room.
const qrSource = ref(null);
let wideQuery = null;
const tellStageAboutTheWindow = () => {
  wide.value = !wideQuery || wideQuery.matches;
  stage.boardOn = staged.value;
  nextTick(refreshCover);
};
watch(staged, (on) => {
  stage.boardOn = on;
});
const paintBoard = async () => {
  await nextTick();
  // qrcode.vue draws its canvas when it mounts or updates.
  await nextTick();
  stage.boardState = {
    url: displayUrl.value,
    code: code.value,
    title: title.value,
    qr: qrSource.value?.querySelector("canvas") || null,
    go: false,
  };
  // A guest's wall is still saying "Opening the room" when this lobby arrives. It keeps saying
  // so until there is a code to show, so the room never sees a board of empty tiles.
  if (code.value) stage.boardState.ask = null;
  // The wall must not stay dark while another tab has the room.
  else if (props.elsewhere)
    stage.boardState.ask = { busy: true, busyHeading: "Open in another tab" };
  stage.board(stage.boardState);
};
watch([code, displayUrl, title, () => props.elsewhere], () => {
  if (import.meta.client) paintBoard();
});

// Present: the bar steps aside, the camera walks up to the board, and the browser goes
// fullscreen when it allows it.
const presenting = ref(false);
const setPresenting = (on) => {
  presenting.value = on;
  stage.present = on;
  listOpen.value = false;
  nextTick(refreshCover);
};
const togglePresent = async () => {
  const on = !presenting.value;
  setPresenting(on);
  if (staged.value) cue("sweep", { back: !on });
  try {
    if (on) await document.documentElement.requestFullscreen?.();
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // Fullscreen can be refused; presenting inside the window still works.
  }
};
const onFullscreenChange = () => {
  // Esc leaves fullscreen, and presenting with it.
  if (!document.fullscreenElement && presenting.value) setPresenting(false);
};
const onKeydown = (event) => {
  if (event.key !== "Escape") return;
  if (document.querySelector('[role="dialog"]:not([aria-modal="false"])'))
    return;
  if (listOpen.value) listOpen.value = false;
  else if (presenting.value && !document.fullscreenElement)
    setPresenting(false);
};
const onWindowChange = () => {
  tellStageAboutTheWindow();
  if (presenting.value && !staged.value) togglePresent();
};
// The list and the name form stand over the stage: no player may sit behind them.
watch([listOpen, () => props.hostNameError], () => nextTick(refreshCover));

// Sounds the page makes itself: without the stage, a player coming or going.
watch(playerCount, (count, before) => {
  if (staged.value || starting.value) return;
  cue(count > before ? "land" : "leave");
});

onMounted(() => {
  wideQuery = window.matchMedia(STAGED);
  wideQuery.addEventListener("change", onWindowChange);
  tellStageAboutTheWindow();
  hydrated.value = true;
  stage.present = false;
  stage.whenReady(paintBoard);
  document.addEventListener("pointerdown", closeListOutside);
  document.addEventListener("fullscreenchange", onFullscreenChange);
  window.addEventListener("keydown", onKeydown);
});

onBeforeUnmount(() => {
  clearTimeout(startTimer);
  clearTimeout(goTimer);
  wideQuery?.removeEventListener("change", onWindowChange);
  document.removeEventListener("pointerdown", closeListOutside);
  document.removeEventListener("fullscreenchange", onFullscreenChange);
  window.removeEventListener("keydown", onKeydown);
  if (presenting.value && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  stage.roster = null;
  stage.players = 0;
  stage.present = false;
  stage.boardState = null;
  listUserStore.removeAllUsers();
});
</script>

<style scoped>
/* Before the page hydrates both lobbies are in the markup; the window picks one.
   Keep the query in step with STAGED in the script. */
@media (min-width: 1024px) and (min-height: 600px) {
  .host-lobby--stage .host-lobby-flat {
    display: none;
  }
}

@media not ((min-width: 1024px) and (min-height: 600px)) {
  .host-lobby-staged {
    display: none;
  }
}
</style>
