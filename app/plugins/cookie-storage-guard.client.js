// Cookie pop-up (COOKIE_FLOW): blocks the optional "Functional" browser storage
// (music-store, ai-settings-store) until the visitor says yes to Functional.
// Every other key is saved exactly as before. With the flow off nothing changes.
import { FUNCTIONAL_STORAGE_KEYS } from "@/config/cookieNotice";
import {
  clearOptional,
  isAllowed,
  loadCookieConsentConfig,
  useCookieChoice,
  useCookieConsentConfig,
} from "@/composables/cookieConsent";

const GUARD_FLAG = "__jovvixCookieStorageGuard";

// shouldBlockWrite is the guard rule, kept pure so it is easy to test.
export const shouldBlockWrite = (key, config, choice) =>
  Boolean(config?.enabled) &&
  FUNCTIONAL_STORAGE_KEYS.includes(key) &&
  !isAllowed(config, choice, "functional");

export default defineNuxtPlugin(async () => {
  const config = useCookieConsentConfig();
  const choice = useCookieChoice();

  if (!Storage.prototype[GUARD_FLAG]) {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        this === window.localStorage &&
        shouldBlockWrite(key, config.value, choice.value)
      ) {
        return;
      }
      return originalSetItem.call(this, key, value);
    };
    Storage.prototype[GUARD_FLAG] = true;
  }

  // Wait for the settings before the app starts, so no optional write slips
  // through. With the flow on, remove optional data the visitor has not allowed.
  await loadCookieConsentConfig();
  if (config.value.enabled) {
    clearOptional();
  }
});
