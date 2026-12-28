<script setup>
const url = "/final_score/user";
const route = useRoute();
const username = computed(() => route.params.user);
const userPlayedQuiz = computed(() => route.query.user_played_quiz);
const isHost = computed(() => route.query.host === "1");

// The stage layout: the winners' ceremony plays on it, and the results page that follows
// uses its plain mode, which is the old "empty" layout.
definePageMeta({
  layout: "stage",
  hideSidebar: true,
  stageImmersive: true,
});

useSeoMeta({
  title: "Quiz Results - jovVix",
  description:
    "View your quiz results, ranking, and per-question analysis after the game.",
});
</script>

<template>
  <FinalScoreBoard
    :key="String(route.query.user_played_quiz || '')"
    :is-admin="false"
    :is-host="isHost"
    :user-name="username"
    :user-u-r-l="url"
    :user-played-quiz="userPlayedQuiz"
  />
</template>
