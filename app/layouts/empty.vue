<template>
  <div class="lg:flex lg:h-screen lg:overflow-hidden">
    <Sidebar v-if="!hideSidebar" />
    <div id="main-content" tabindex="-1" class="lg:flex-1 lg:overflow-y-auto">
      <slot></slot>
      <AppFooter />
    </div>
  </div>
</template>

<script setup>
import Sidebar from "@/components/common/Sidebar.vue";
import AppFooter from "@/components/common/AppFooter.vue";

const route = useRoute();
const hideSidebar = computed(() => route.meta.hideSidebar === true);
</script>
