<template>
  <footer
    v-if="consentConfig.enabled"
    class="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t-2 border-dashed border-jv-ink/15 px-4 py-4 font-body text-sm text-jv-ink/70"
  >
    <a
      :href="consentConfig.terms_url"
      target="_blank"
      rel="noopener noreferrer"
      class="underline underline-offset-4 hover:text-jv-ink"
      >Terms of Use</a
    >
    <a
      :href="consentConfig.privacy_url"
      target="_blank"
      rel="noopener noreferrer"
      class="underline underline-offset-4 hover:text-jv-ink"
      >Privacy Policy</a
    >
  </footer>
</template>

<script setup>
import { onMounted } from "vue";
import { loadConsentConfig, useConsentConfig } from "@/composables/consent";

// Shows the Terms and Privacy links only when the consent flow is enabled.
const consentConfig = useConsentConfig();

onMounted(() => {
  loadConsentConfig();
});
</script>
