<template>
  <main
    class="flex min-h-screen min-w-0 flex-col bg-jv-canvas px-4 py-5 sm:px-6 md:px-8 md:py-6"
  >
    <PublicQuizSection class="w-full min-w-0" />
  </main>
</template>

<script setup>
import PublicQuizSection from "@/components/landing/PublicQuizSection.vue";

definePageMeta({ layout: "empty" });

const route = useRoute();
const { baseUrl } = useRuntimeConfig().public;
const canonicalUrl = new URL(route.path, baseUrl).href;
const shareImageUrl = new URL("/og-image.png", baseUrl).href;

useHead({
  link: [{ rel: "canonical", href: canonicalUrl }],
});

useSeoMeta({
  title: "Public Quizzes - jovVix",
  description:
    "Browse public jovVix quizzes by category. Play solo or host live.",
  ogTitle: "Public Quizzes - jovVix",
  ogDescription:
    "Browse public jovVix quizzes by category. Play solo or host live.",
  ogType: "website",
  ogUrl: canonicalUrl,
  ogImage: shareImageUrl,
});
</script>
