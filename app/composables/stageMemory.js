// The two small things the stage remembers in this browser tab (sessionStorage): the avatar
// colour a player picked, and whether a quiz's winners' ceremony has already been watched.
// They are conveniences, so they follow the "Preferences" choice of the cookie pop-up:
// - with the cookie flow off they are saved as before;
// - with it on they are saved only after a yes to Preferences, and removed on a no
//   (see clearOptional in composables/cookieConsent.js);
// - while the cookie settings cannot be loaded nothing is saved.
// Nothing breaks without them: the colour falls back to the default after a reload and the
// ceremony plays again.
import {
  hasConsent,
  loadCookieConsentConfig,
} from "@/composables/cookieConsent";

const store = () => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    // Storage can be blocked by the browser.
    return null;
  }
};

// mayRemember is the rule on its own, so it is easy to test.
export const mayRemember = (config, preferencesAllowed) =>
  Boolean(config?.loaded) && (!config.enabled || preferencesAllowed);

export const stageRemember = async (key, value) => {
  const config = await loadCookieConsentConfig();
  if (!mayRemember(config, hasConsent("functional"))) return false;
  try {
    store()?.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
};

// Reading never stores anything. After a no to Preferences the value is already gone.
export const stageRecall = (key) => {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

export const stageForget = (key) => {
  try {
    store()?.removeItem(key);
  } catch {
    // Nothing was stored.
  }
};
