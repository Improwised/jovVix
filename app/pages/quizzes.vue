<template>
  <main ref="root">
    <StageLibrary />
  </main>
</template>

<script setup>
import { ref } from "vue";
import StageLibrary from "@/components/landing/stage/StageLibrary.vue";
import { useStageScroll } from "@/composables/useStage";

// The public quizzes page stands on the 3D stage, like the home page: the whole library,
// by category, on one flat wall.
definePageMeta({ layout: "stage" });

const root = ref(null);
useStageScroll(root, null, "quizzes");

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
