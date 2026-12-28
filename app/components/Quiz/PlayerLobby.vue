<template>
  <main ref="page" class="min-h-dvh pb-20 pt-[104px]" :aria-busy="connecting">
    <!-- The lobby has no top nav: only a way out and the sound switch float over the stage. -->
    <StageButton
      variant="ghost"
      size="sm"
      data-stage-cover
      class="fixed left-3.5 top-3.5 z-30"
      :disabled="leaving"
      @click="leaveLobby"
    >
      Leave
    </StageButton>
    <StageButton
      variant="ghost"
      size="sm"
      data-stage-cover
      class="fixed right-3.5 top-3.5 z-30"
      :aria-label="music ? 'Mute music' : 'Unmute music'"
      :aria-pressed="music"
      @click="toggleMusic"
    >
      <Volume2 v-if="music" class="size-[1.15em]" :stroke-width="2" />
      <VolumeX v-else class="size-[1.15em]" :stroke-width="2" />
      <!-- A phone waits in silence unless asked: the label says there is something to hear. -->
      <span class="max-[420px]:hidden">{{
        music ? "Sound on" : "Sound off"
      }}</span>
    </StageButton>

    <div class="stage-wrap">
      <header
        data-stage-cover
        class="mx-auto mb-6 flex max-w-[560px] flex-col items-center gap-3 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-[22px] py-[18px] text-center shadow-brutal"
      >
        <StageEyebrow>Live quiz session</StageEyebrow>
        <h1
          class="max-w-full break-words font-stage-display text-[clamp(1.6rem,3.6vw,2.9rem)] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
        >
          {{ title }}
        </h1>
        <span class="text-jv-muted" role="status">{{ statusText }}</span>
      </header>

      <!-- On a phone the cards fill the screen, so the page leaves a gap here and the stage
           stands your ball in it, on the front row. -->
      <div
        ref="gap"
        class="hidden h-[148px] max-[860px]:block"
        aria-hidden="true"
      />

      <div
        ref="cards"
        class="grid grid-cols-[minmax(280px,380px)_1fr] items-start gap-[18px] max-[860px]:grid-cols-1"
      >
        <section
          data-stage-cover
          class="flex flex-col items-start gap-3.5 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-yellow p-[clamp(18px,2.4vw,28px)] shadow-brutal"
          aria-label="You"
        >
          <div class="flex max-w-full flex-wrap items-center gap-3">
            <StageAvatar :color="avatarColor" size="lg" />
            <div class="flex min-w-0 flex-col gap-0.5">
              <span class="text-[.82rem] text-jv-muted">Playing as</span>
              <h2
                class="break-words font-stage-display text-[1.3rem] font-semibold leading-[1.08] tracking-[-0.01em] text-jv-ink"
              >
                {{ displayName }}
              </h2>
            </div>
          </div>
          <span
            class="inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-mint px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink"
          >
            {{ connecting ? "Connecting to room" : "Connected to room" }}
            {{ code }}
          </span>
          <StageButton variant="ghost" :disabled="leaving" @click="leaveLobby">
            Leave lobby
          </StageButton>
        </section>

        <StageParticipants
          data-stage-cover
          :players="players"
          :count="playerCount"
          :max="chipMax"
        />
      </div>
    </div>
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
import { useNuxtApp, useRouter } from "nuxt/app";
import { usePush } from "notivue";
import { Volume2, VolumeX } from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import StageParticipants from "@/components/landing/stage/StageParticipants.vue";
import { useStage, useStageCover } from "@/composables/useStage";
import { stageRecall, stageRemember } from "@/composables/stageMemory";
import { avatarColorFor } from "@/lib/stage/avatar";
import { useStageSound } from "~~/composables/useStageSound";
import { useSessionStore } from "~~/store/session";

// The lobby a player waits in after joining with a code. The host has its own lobby in
// Quiz/HostLobby.vue; this one sits on the 3D stage, so the page that shows it must use
// the "stage" layout.
const props = defineProps({
  // The latest socket message for this player.
  data: { type: Object, default: () => ({}) },
  code: { type: String, default: "" },
  userName: { type: String, default: "" },
  quizTitle: { type: String, default: "" },
  // True until the room has answered: same screen, nobody seated yet.
  connecting: { type: Boolean, default: false },
  // Everyone waiting in the room, as the server sends it to players:
  // { count, players: [{ name, me?, host? }] }. Null until the first roster arrives.
  participants: { type: Object, default: null },
});

const AVATAR_KEY = "jv-stage-avatar";
const DEFAULT_AVATAR = "#e4dff4";

const app = useNuxtApp();
const toast = usePush();
const router = useRouter();
const stage = useStage();
// No 3D player may sit half behind one of this page's cards.
const page = ref(null);
useStageCover(page);
const { apiUrl } = useRuntimeConfig().public;

const title = computed(
  () =>
    props.quizTitle ||
    props.data?.quizTitle ||
    props.data?.title ||
    props.data?.data?.quizTitle ||
    "Live Quiz"
);
const statusText = computed(() =>
  props.connecting
    ? "Connecting you to the lobby..."
    : "You are in. The quiz will start soon."
);
const displayName = computed(() => (props.userName || "").trim() || "Player");

// The ball keeps the colour picked on the join ticket, also across a reload.
const avatarColor = ref(
  (import.meta.client && stage.meState?.color) || DEFAULT_AVATAR
);

// The roster shows a beat after the room answers. You are always first; if the server's
// list has not arrived (or missed you), you still see yourself.
const seated = ref(false);
const roster = computed(() => {
  const list = Array.isArray(props.participants?.players)
    ? props.participants.players
    : [];
  const me = { id: "me", name: displayName.value, color: avatarColor.value };
  const others = list
    .filter((player) => !player.me && player.name)
    .map((player) => ({
      id: `${player.host ? "host" : "player"}:${player.name}`,
      name: player.name,
      // The colour comes from the name, so a chip keeps it as the list changes.
      color: avatarColorFor(player.name),
      host: player.host === true,
    }));
  return [me, ...others];
});
const players = computed(() => (seated.value ? roster.value : []));
const playerCount = computed(() => {
  if (!seated.value) return 0;
  const sent = Number(props.participants?.count) || 0;
  const meMissing = !props.participants?.players?.some((player) => player.me);
  return Math.max(roster.value.length, sent + (sent && meMissing ? 1 : 0));
});

// One ball sits down in the 3D crowd for every player in the room.
watch(
  playerCount,
  (count) => {
    stage.players = count;
  },
  { immediate: true }
);

// The floor in front of the rows is where players sit down, front row first, so the page
// always leaves it in view and tells the stage where it is (`stage.seatY`, pixels from the
// top of the window; the stage stands the middle of the front row there).
// On a wide window the floor is everything under the cards: the roster shows only as many
// rows as leave it free and counts the rest. On a narrow one it is the gap above the cards.
const FLOOR = 240; // the least height of floor kept under the cards
const CHIP_ROW = 66; // a roster chip and the space under it
const CHIP_COL = 150;
const ROSTER_MAX = 30;
const gap = ref(null);
const cards = ref(null);
const chipMax = ref(ROSTER_MAX);
let floorFrame = 0;
const measureFloor = () => {
  floorFrame = 0;
  if (!cards.value) return;
  const height = window.innerHeight;
  const gapBox = gap.value?.getBoundingClientRect();
  if (gapBox?.height) {
    chipMax.value = ROSTER_MAX;
    stage.seatY = gapBox.top + gapBox.height / 2 + 12;
    return;
  }
  const list = cards.value.querySelector("ul");
  if (list) {
    const top = list.getBoundingClientRect().top + window.scrollY;
    const columns = Math.max(1, Math.floor((list.clientWidth + 10) / CHIP_COL));
    const rows = Math.min(
      6,
      Math.max(2, Math.floor((height - FLOOR - 90 - top) / CHIP_ROW))
    );
    const room = rows * columns;
    chipMax.value = playerCount.value > room ? room - 1 : room;
  }
  const bottom = cards.value.getBoundingClientRect().bottom;
  stage.seatY = Math.max(
    1,
    Math.min(height - 64, Math.max(bottom + 72, height - FLOOR))
  );
};
const queueFloor = () => {
  if (!floorFrame) floorFrame = requestAnimationFrame(measureFloor);
};
let floorWatch = null;
const SCROLL = { passive: true, capture: true };
watch([playerCount, chipMax], () => nextTick(queueFloor));

let seatTimer = null;
const takeSeat = () => {
  seated.value = true;
};
watch(
  () => props.connecting,
  (connecting) => {
    if (!import.meta.client || connecting || seated.value) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) takeSeat();
    else seatTimer = setTimeout(takeSeat, 900);
  },
  { immediate: true }
);

watch(
  () => props.data,
  (message) => {
    if (message?.status == app.$Fail) toast.error(message.data);
  },
  { deep: true, immediate: true }
);

// Sound, on only when the player has switched it on: a room full of phones should be quiet,
// and the host's screen plays for everyone. The band grows with the room.
const { on: music, toggle: toggleMusic } = useStageSound({
  music: true,
  players: playerCount,
});

const leaving = ref(false);
const leaveLobby = async () => {
  if (leaving.value) return;
  leaving.value = true;
  try {
    const room = await $fetch(
      `${apiUrl}/rooms/lookup?code=${encodeURIComponent(props.code)}`,
      { credentials: "include" }
    );
    await $fetch(`${apiUrl}/rooms/${room.data.id}/leave`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Best-effort: the room may have expired or the membership was already cleared.
    // Always navigate away so the player is not stuck.
  }
  useSessionStore().clearPlaySession();
  await router.push("/join");
};

onMounted(() => {
  // The colour is kept for a reload only with a yes to Preferences (see stageMemory.js).
  if (stage.meState?.color) {
    stageRemember(AVATAR_KEY, stage.meState.color);
  } else {
    avatarColor.value = stageRecall(AVATAR_KEY) || DEFAULT_AVATAR;
  }
  // Your seat in the 3D crowd wears the same colour.
  stage.whenReady(() => stage.me({ color: avatarColor.value }));
  measureFloor();
  window.addEventListener("resize", queueFloor);
  // Whichever element scrolls the page, the gap moves with it.
  document.addEventListener("scroll", queueFloor, SCROLL);
  if (window.ResizeObserver && cards.value) {
    floorWatch = new ResizeObserver(queueFloor);
    floorWatch.observe(cards.value);
  }
});

onBeforeUnmount(() => {
  clearTimeout(seatTimer);
  cancelAnimationFrame(floorFrame);
  window.removeEventListener("resize", queueFloor);
  document.removeEventListener("scroll", queueFloor, SCROLL);
  floorWatch?.disconnect();
  stage.seatY = 0;
  stage.players = 0;
});
</script>
