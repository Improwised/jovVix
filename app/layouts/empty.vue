<template>
  <div class="lg:flex lg:h-screen lg:overflow-hidden">
    <Sidebar v-if="!hideSidebar" />
    <div
      id="main-content"
      ref="mainContent"
      tabindex="-1"
      class="lg:flex-1 lg:overflow-y-auto"
    >
      <slot></slot>
      <AppFooter v-if="!hideFooter" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import Sidebar from "@/components/common/Sidebar.vue";
import AppFooter from "@/components/common/AppFooter.vue";

const route = useRoute();
const hideSidebar = computed(() => route.meta.hideSidebar === true);
const hideFooter = computed(() => route.meta.hideFooter === true);
const mainContent = ref(null);

// On desktop this div is the scroll container, so the router's window reset
// does not reach it. Start every new page at the top.
watch(
  () => route.path,
  () => {
    if (mainContent.value) mainContent.value.scrollTop = 0;
  }
);
</script>
