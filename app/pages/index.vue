<template>
  <main ref="root">
    <StageHero>
      <template #welcome>
        <FirstQuizWelcome />
      </template>
    </StageHero>

    <StageSection
      side="right"
      eyebrow="Doors open"
      title="A code, a QR, and the room is in."
      :ticks="doorsTicks"
    >
      <template #lead>
        <div>
          <span
            class="pr-[.1em] font-stage-display text-[clamp(3rem,8vw,5.6rem)] font-extrabold leading-[.9] tabular-nums text-jv-coral [-webkit-text-stroke:2.5px_var(--jv-ink)] [text-shadow:5px_5px_0_var(--jv-ink)]"
            >{{ crowdCount }}</span
          >
          <span class="text-jv-muted"> players seated as you scroll</span>
        </div>
      </template>
    </StageSection>

    <StageSection
      eyebrow="The scoreboard"
      title="Every answer moves the board."
      lede="Fast correct answers score more. Ranks update after each question, and the top three get a podium."
      :ticks="boardTicks"
    />

    <StageSection
      side="right"
      eyebrow="Building a quiz"
      title="Write it, import it, or ask your own AI."
      lede="Bring your own key for OpenRouter, Groq, Google AI Studio, OpenAI or any LiteLLM endpoint. Keys sit in a vault encrypted with AES-256-GCM."
      :ticks="buildTicks"
    >
      <div class="flex flex-wrap items-center gap-3">
        <StageButton to="/admin/quiz/list-quiz" variant="mint">
          Try AI generation
        </StageButton>
        <StageButton to="/admin/quiz/list-quiz?create=1" variant="ghost">
          Open the editor
        </StageButton>
      </div>
    </StageSection>

    <!-- The wheel shares the empty floor with the trending cards: the stage holds still
         until the screens arrive. -->
    <StageTrending data-stage-cap="0.21" />
    <StageWheel />
    <StageScreens ref="screens" />
    <StagePlans />
  </main>
</template>

<script setup>
import FirstQuizWelcome from "@/components/landing/FirstQuizWelcome.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageHero from "@/components/landing/stage/StageHero.vue";
import StagePlans from "@/components/landing/stage/StagePlans.vue";
import StageScreens from "@/components/landing/stage/StageScreens.vue";
import StageSection from "@/components/landing/stage/StageSection.vue";
import StageTrending from "@/components/landing/stage/StageTrending.vue";
import StageWheel from "@/components/landing/stage/StageWheel.vue";
import { useStageScroll } from "@/composables/useStage";
import { useStageSound } from "@/composables/useStageSound";
import { redirectIfAccountWillBeDeleted } from "@/composables/withdrawnAccount";
import { useUsersStore } from "~~/store/users";

definePageMeta({
  // The home page is the stage: its layout holds the 3D canvas and the floating nav.
  layout: "stage",
});

const doorsTicks = [
  "Players join at app.jovvix.com/join with a 6-digit code or one QR scan",
  "They pick a name and an avatar. Nothing to install",
  "The host starts when the room is ready, or plays along too",
];
const boardTicks = [
  "Live rank board and answer chart between questions",
  "Winners podium with confetti at the end",
  "Solo play keeps a best-attempt leaderboard for public quizzes",
  "Multi-quiz rooms: one join code, scores carried across quizzes",
];
const buildTicks = [
  "Four question types: multiple choice, survey, code and image",
  "14 languages and adjustable difficulty for AI generation",
  "Upload one CSV or several, preview, then edit in the browser",
];

const root = ref(null);
const screens = ref(null);

// The crowd fills as the page scrolls from the hero into "Doors open".
const crowdCount = ref(12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// The music tells the same story as the scroll: a small band for the hero, growing as the
// crowd pours in, full for the scoreboard, and only the piano once the room has emptied.
const band = ref(1);
const bandAt = (f) => {
  if (f < 0.3) return 1;
  if (f < 1.05) return f < 0.55 ? 1 : f < 0.8 ? 2 : 3;
  if (f < 2.3) return 3;
  if (f < 4.5) return 2;
  return f < 5.69 ? 0 : 2;
};
useStageSound({ music: true, level: band });
useStageScroll(root, (f) => {
  const seated =
    f < 0.3 ? 12 : Math.round(clamp((f - 0.3) / 0.75, 0.08, 1) * 156);
  if (seated !== crowdCount.value) crowdCount.value = seated;
  const size = bandAt(f);
  if (size !== band.value) band.value = size;
  screens.value?.onProgress?.(f);
});

const usersStore = useUsersStore();
const route = useRoute();
const { baseUrl } = useRuntimeConfig().public;
const canonicalUrl = new URL(route.path, baseUrl).href;
const shareImageUrl = new URL("/og-image.png", baseUrl).href;

useHead({
  link: [{ rel: "canonical", href: canonicalUrl }],
});

useSeoMeta({
  title: "jovVix - Real-time Quiz Platform",
  description:
    "Create and host real-time interactive quizzes with jovVix. Engage your audience with live multiplayer games, instant scoring, and shareable results.",
  ogTitle: "jovVix - Real-time Quiz Platform",
  ogDescription:
    "Create and host real-time interactive quizzes with jovVix. Engage your audience with live multiplayer games, instant scoring, and shareable results.",
  ogType: "website",
  ogUrl: canonicalUrl,
  ogImage: shareImageUrl,
});

onMounted(() => {
  if (route.hash) {
    document.querySelector(route.hash)?.scrollIntoView({ behavior: "smooth" });
  }
});

// Asks only for a registered user, not for guests or signed-out visitors. Right
// after sign-in the saved user is still empty; the sidebar fills it a moment
// later, so this waits for it.
onMounted(() => {
  watch(
    () => usersStore.getUserData()?.role,
    (role) => {
      if (role === "admin-user") redirectIfAccountWillBeDeleted();
    },
    { immediate: true }
  );
});
</script>
