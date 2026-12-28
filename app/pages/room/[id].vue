<script setup>
const route = useRoute();

// The room between two quizzes sits on the 3D stage, like the lobby it leads to, so this page
// uses the stage layout, without the top nav.
definePageMeta({
  layout: "stage",
  hideSidebar: true,
  stageImmersive: true,
});

useSeoMeta({
  title: "Quiz room - jovVix",
  robots: "noindex, nofollow",
});
</script>

<template>
  <QuizRoomLobby
    :key="String(route.params.id)"
    :room-id="String(route.params.id)"
  />
</template>
