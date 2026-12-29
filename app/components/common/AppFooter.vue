<template>
  <footer
    v-if="terms || privacyUrl || cookies"
    class="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t-2 border-dashed border-jv-ink/15 px-4 py-4 font-body text-sm text-jv-ink/70"
  >
    <a
      v-if="terms"
      :href="terms"
      target="_blank"
      rel="noopener noreferrer"
      data-test="footer-terms"
      class="underline underline-offset-4 hover:text-jv-ink"
      >Terms of Use</a
    >
    <a
      v-if="privacyUrl"
      :href="privacyUrl"
      target="_blank"
      rel="noopener noreferrer"
      data-test="footer-privacy"
      class="underline underline-offset-4 hover:text-jv-ink"
      >Privacy Policy</a
    >
    <button
      v-if="cookies"
      type="button"
      data-test="footer-cookie-settings"
      class="underline underline-offset-4 hover:text-jv-ink"
      @click="openCookieSettings"
    >
      {{ COOKIE_BUTTONS.settings }}
    </button>
  </footer>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { loadConsentConfig, useConsentConfig } from "@/composables/consent";
import {
  loadCookieConsentConfig,
  useCookieBannerOpen,
  useCookieConsentConfig,
} from "@/composables/cookieConsent";
import { COOKIE_BUTTONS } from "@/config/cookieNotice";

// Terms and Privacy links when the consent flow is enabled; a "Cookie settings"
// link when the cookie flow is enabled. Each switch works on its own.
const consentConfig = useConsentConfig();
const cookieConfig = useCookieConsentConfig();
// Render only in the browser after mount: the server does not know the
// settings yet, so rendering earlier makes the server and browser HTML differ.
// A page that asked for them on the server hands them over as `known`.
const props = defineProps({ known: { type: Object, default: null } });
const mounted = ref(false);
const ready = computed(
  () => mounted.value && consentConfig.value.loaded && cookieConfig.value.loaded
);
const before = computed(() => (ready.value ? null : props.known));

const terms = computed(() =>
  before.value
    ? before.value.terms
    : mounted.value && consentConfig.value.enabled
      ? consentConfig.value.terms_url
      : ""
);
const cookies = computed(() =>
  before.value
    ? before.value.cookies
    : mounted.value && cookieConfig.value.enabled
);
const privacyUrl = computed(() => {
  if (before.value) return before.value.privacy;
  if (!mounted.value) return "";
  return consentConfig.value.enabled
    ? consentConfig.value.privacy_url
    : cookieConfig.value.enabled
      ? cookieConfig.value.privacy_url
      : "";
});

const openCookieSettings = () => {
  useCookieBannerOpen().value = true;
};

onMounted(() => {
  mounted.value = true;
  loadConsentConfig();
  loadCookieConsentConfig();
});
</script>
