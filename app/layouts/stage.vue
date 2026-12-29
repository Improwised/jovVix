<template>
  <!-- The stage layout: one 3D canvas behind every page that uses it. Moving between
       those pages keeps this layout mounted, so the scene is built once and only the
       camera travels. A floating top nav replaces the sidebar here. -->
  <div
    :id="ui.plain ? undefined : 'main-content'"
    tabindex="-1"
    class="outline-none"
    :class="[
      ui.plain
        ? 'lg:flex lg:h-screen lg:overflow-hidden'
        : 'relative font-stage leading-[1.55] text-jv-ink',
      { 'stage-no-gl': noGl && !ui.plain },
    ]"
  >
    <ClientOnly>
      <StageCanvas v-if="!noGl" v-show="!ui.plain" @fail="stageFailed" />
    </ClientOnly>
    <StageNav v-if="!immersive" />
    <!-- In plain mode this is the old "empty" layout: the page scrolls inside it on desktop. -->
    <div
      :id="ui.plain ? 'main-content' : undefined"
      :tabindex="ui.plain ? -1 : undefined"
      :class="
        ui.plain
          ? 'outline-none lg:flex-1 lg:overflow-y-auto'
          : 'relative z-[1]'
      "
    >
      <slot />
      <!-- Terms, Privacy and cookie settings, as on every other layout. It shows only when
           the consent or cookie flow is on, and never over the lobby or the game. It stands on
           paper so the links stay readable over the stage floor. -->
      <AppFooter
        v-if="!immersive && !hideFooter"
        class="bg-[rgba(253,251,247,.92)] font-stage"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import AppFooter from "@/components/common/AppFooter.vue";
import StageCanvas from "@/components/landing/stage/StageCanvas.client.vue";
import StageNav from "@/components/landing/stage/StageNav.vue";
import { useStage, useStageUi } from "@/composables/useStage";

const noGl = ref(false);
const ui = useStageUi();
// Pages can ask whether the stage is there (see the host lobby's QR).
const stageFailed = () => {
  noGl.value = true;
  ui.value.noGl = true;
};
// The 3D is fetched while the page is still waking up, so the stage is there sooner after a load.
if (import.meta.client)
  Promise.all([import("three"), import("@/lib/stage/scene")]).catch(() => {});
const route = useRoute();
// The lobby and the game run without the top nav.
const immersive = computed(() => route.meta.stageImmersive === true);
const hideFooter = computed(() => route.meta.hideFooter === true);

// A hidden stage should not keep drawing.
watch(
  () => ui.value.plain,
  (plain) => {
    useStage().paused = plain;
  },
  { immediate: true }
);

useHead({
  link: [
    // The stage faces load on these pages only; the rest of the app keeps its own fonts.
    {
      rel: "stylesheet",
      href: "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Unbounded:wght@500;600;700;800&display=swap",
    },
  ],
});
</script>

<style scoped>
/* No WebGL: the same dotted paper the rest of the app uses, instead of the stage. */
.stage-no-gl {
  background:
    radial-gradient(rgba(45, 45, 45, 0.12) 1px, transparent 1px) 0 0 / 20px 20px,
    var(--jv-canvas);
  background-attachment: fixed;
}
</style>
