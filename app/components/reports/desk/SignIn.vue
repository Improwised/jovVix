<script setup>
/* shown when a report needs an account: signing in brings the reader back to it */
const route = useRoute();
</script>

<template>
  <NuxtLink
    :to="{ path: '/account/login', query: { returnTo: route.fullPath } }"
    >Sign in</NuxtLink
  >
</template>
