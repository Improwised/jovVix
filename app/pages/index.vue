<template>
  <main
    class="relative flex flex-col gap-6 px-4 py-4 sm:gap-8 sm:px-6 md:px-8 md:py-5"
  >
    <LandingTopActions v-if="!showWelcome" />
    <FirstQuizWelcome @visibility-change="showWelcome = $event" />
    <HeroSection :compact="showWelcome" />
    <JoinLiveQuiz />
    <PublicQuizSection trending />
  </main>
</template>

<script setup>
import FirstQuizWelcome from "@/components/landing/FirstQuizWelcome.vue";
import HeroSection from "@/components/landing/HeroSection.vue";
import JoinLiveQuiz from "@/components/Quiz/JoinLiveQuiz.vue";
import LandingTopActions from "@/components/landing/LandingTopActions.vue";
import PublicQuizSection from "@/components/landing/PublicQuizSection.vue";
import { redirectIfAccountWillBeDeleted } from "@/composables/withdrawnAccount";
import { useUsersStore } from "~~/store/users";

definePageMeta({
  layout: "empty",
});

const showWelcome = ref(false);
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
