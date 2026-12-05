// Cookie pop-up (COOKIE_FLOW): blocks the optional "Functional" browser storage
// (music-store, ai-settings-store) until the visitor says yes to Functional.
// Every other key is saved exactly as before. With the flow off nothing changes.
import { watch } from "vue";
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

// createGuardedSetItem wraps localStorage.setItem.
// Until the settings have loaded, writes to the functional keys are held
// (last value per key). settle() then saves them if they are allowed (always
// when the flow is off) or drops them. After that the guard rule applies.
export const createGuardedSetItem = (originalSetItem, getConfig, getChoice) => {
  const held = new Map();
  let settled = false;

  const setItem = function (key, value) {
    if (this === window.localStorage) {
      if (!settled && FUNCTIONAL_STORAGE_KEYS.includes(key)) {
        held.set(key, String(value));
        return;
      }
      if (shouldBlockWrite(key, getConfig(), getChoice())) {
        return;
      }
    }
    return originalSetItem.call(this, key, value);
  };

  const settle = () => {
    settled = true;
    held.forEach((value, key) => {
      if (!shouldBlockWrite(key, getConfig(), getChoice())) {
        originalSetItem.call(window.localStorage, key, value);
      }
    });
    held.clear();
  };

  return { setItem, settle };
};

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
  // Unit tests use the helpers above directly; the running plugin would
  // call the real API and change localStorage for every other test.
  if (import.meta.test) {
    return;
  }
  const config = useCookieConsentConfig();
  const choice = useCookieChoice();

  if (Storage.prototype[GUARD_FLAG]) {
    return;
  }
  const guard = createGuardedSetItem(
    Storage.prototype.setItem,
    () => config.value,
    () => choice.value
  );
  Storage.prototype.setItem = guard.setItem;
  Storage.prototype[GUARD_FLAG] = true;

  // Do not make the app wait for the settings: load them in the background.
  // Held writes are released only after the settings really loaded. If the
  // request fails, nothing optional is saved; the pop-up retries the load,
  // and this watch then settles. With the flow on, remove optional data the
  // visitor has not allowed.
  const settleWhenLoaded = createSettleWhenLoaded(
    () => config.value,
    guard.settle,
    clearOptional
  );
  watch(config, settleWhenLoaded, { deep: true });
  loadCookieConsentConfig().then(settleWhenLoaded);
});
