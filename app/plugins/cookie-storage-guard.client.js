// Cookie pop-up (COOKIE_FLOW): connects the "Preferences" storage guard
// (composables/cookieStorage.js) to the cookie settings and the visitor's
// choice. Only the music and AI stores save through that guard; the page's
// localStorage is not changed. With the flow off nothing changes.
import { watch } from "vue";
import {
  clearOptional,
  loadCookieConsentConfig,
  useCookieChoice,
  useCookieConsentConfig,
} from "@/composables/cookieConsent";
import { functionalStorageGuard } from "@/composables/cookieStorage";
import { FUNCTIONAL_STORAGE_KEYS } from "@/config/cookieNotice";

// createSettleWhenLoaded returns a function that releases the held writes
// once, and only after the settings really loaded (config.loaded). A failed
// load leaves loaded=false, so nothing optional is saved until a retry works.
export const createSettleWhenLoaded = (getConfig, settle, clear) => {
  let settled = false;
  return () => {
    const config = getConfig();
    if (settled || !config?.loaded) {
      return;
    }
    settled = true;
    settle();
    if (config.enabled) {
      clear();
    }
  };
};

export default defineNuxtPlugin(() => {
  // Unit tests use the helpers directly; the running plugin would call the
  // real API.
  if (import.meta.test) {
    return;
  }
  const config = useCookieConsentConfig();
  const choice = useCookieChoice();

  // Do not make the app wait for the settings: load them in the background.
  // Held writes are released only after the settings really loaded. If the
  // request fails, nothing optional is saved; the pop-up retries the load,
  // and this watch then settles. With the flow on, remove optional data the
  // visitor has not allowed.
  const settleWhenLoaded = createSettleWhenLoaded(
    () => config.value,
    () =>
      functionalStorageGuard.settle(
        () => config.value,
        () => choice.value
      ),
    () => {
      // Keep a copy of the saved music and AI settings in memory before they
      // are deleted, so Accept on this page visit saves them again. Reject
      // all and later changes call clearOptional directly: a "no" deletes
      // them for good.
      functionalStorageGuard.holdSaved(FUNCTIONAL_STORAGE_KEYS);
      clearOptional();
    }
  );
  watch(config, settleWhenLoaded, { deep: true });
  // A yes to Preferences saves the settings changed before it.
  watch(choice, () => functionalStorageGuard.flush(), { deep: true });
  loadCookieConsentConfig().then(settleWhenLoaded);
});
