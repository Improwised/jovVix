// Cookie pop-up (COOKIE_FLOW) helpers.
// The choice lives only in the jovvix_consent cookie, which the API sets.
// Default is NO: an optional category is allowed only when the cookie exists,
// has the current policy version and that category is true.
import {
  FUNCTIONAL_SESSION_KEY_PREFIXES,
  FUNCTIONAL_STORAGE_KEYS,
} from "@/config/cookieNotice";
import { useUsersStore } from "~~/store/users";

export const COOKIE_CONSENT_COOKIE = "jovvix_consent";

export const useCookieConsentConfig = () =>
  useState("cookie-consent-config", () => ({ enabled: false, loaded: false }));

// The choice read from the cookie: { v, c: { functional, analytics }, t } or null.
// The browser's ID is in a separate HttpOnly cookie the page never sees.
export const useCookieChoice = () =>
  useState("cookie-consent-choice", () => null);

// Set to true to open the pop-up again from "Cookie settings".
export const useCookieBannerOpen = () =>
  useState("cookie-consent-open", () => false);

// parseCookieChoice decodes the cookie value. Returns null when it is broken.
export const parseCookieChoice = (raw) => {
  if (!raw) {
    return null;
  }
  try {
    const choice = JSON.parse(decodeURIComponent(raw));
    if (!choice || typeof choice !== "object" || !choice.c) {
      return null;
    }
    return choice;
  } catch {
    return null;
  }
};

// readCookieChoice reads jovvix_consent from document.cookie (browser only).
export const readCookieChoice = () => {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${COOKIE_CONSENT_COOKIE}=`;
  const entry = document.cookie
    .split("; ")
    .find((part) => part.startsWith(prefix));
  return parseCookieChoice(entry ? entry.slice(prefix.length) : "");
};

// isAllowed is the default-NO rule, kept pure so it is easy to test.
export const isAllowed = (config, choice, category) => {
  if (!config?.enabled || !choice) {
    return false;
  }
  if (choice.v !== config.version) {
    return false;
  }
  if (category === "analytics" && !config.ga_id) {
    return false;
  }
  return choice.c?.[category] === true;
};

// hasConsent says whether an optional category may be used right now.
export const hasConsent = (category) =>
  isAllowed(useCookieConsentConfig().value, useCookieChoice().value, category);

// needsChoice is true when the flow is on and there is no valid choice
// for the current policy version, so the pop-up must be shown.
export const needsChoice = () => {
  const config = useCookieConsentConfig().value;
  const choice = useCookieChoice().value;
  return Boolean(config.enabled) && (!choice || choice.v !== config.version);
};

// loadCookieConsentConfig reads the pop-up settings from the API once,
// and reads the current choice from the cookie.
// If the call fails the flow is treated as off and the next call tries again.
let configRequest = null;
let serverChoice = null;

// parseServerChoice checks the choice the API sent back. Returns null when it
// is missing or broken.
const parseServerChoice = (choice) =>
  choice &&
  typeof choice === "object" &&
  choice.c &&
  typeof choice.c === "object"
    ? choice
    : null;
export const loadCookieConsentConfig = async () => {
  const config = useCookieConsentConfig();
  if (config.value.loaded) {
    return config.value;
  }
  if (configRequest) {
    return configRequest;
  }

  const { apiUrl } = useRuntimeConfig().public;
  configRequest = (async () => {
    try {
      const response = await $fetch(`${apiUrl}/cookie-consents/config`, {
        method: "GET",
        credentials: "include",
        // The plugins wait for this call, so never let it hang the app.
        timeout: 5000,
      });
      const data = response?.data?.enabled ? response.data : null;
      // The API also sends the choice it read from the cookie it received.
      // It is used first, so a page that cannot read the cookie itself (web
      // app and API on different hosts) still follows the choice.
      serverChoice = parseServerChoice(data?.choice);
      if (data) {
        delete data.choice;
      }
      config.value = { ...(data || { enabled: false }), loaded: true };
    } catch (error) {
      console.log("unable to read cookie consent config", error.message);
      config.value = { enabled: false, loaded: false };
      serverChoice = null;
    }
    // The page's own cookie is used only when the API sent no choice.
    useCookieChoice().value = serverChoice || readCookieChoice();
    return config.value;
  })();

  try {
    return await configRequest;
  } finally {
    configRequest = null;
  }
};

// clearOptional removes optional data straight away for every category that
// is not allowed: the functional storage keys and the Google Analytics cookies.
export const clearOptional = () => {
  if (!hasConsent("functional") && typeof localStorage !== "undefined") {
    FUNCTIONAL_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  }
  if (!hasConsent("functional")) {
    clearSessionPreferences();
  }
  if (!hasConsent("analytics")) {
    deleteAnalyticsCookies();
  }
};

// clearSessionPreferences removes what the stage keeps for this tab (avatar colour,
// "ceremony already watched"), see composables/stageMemory.js.
export const clearSessionPreferences = () => {
  try {
    if (typeof sessionStorage === "undefined") return;
    Object.keys(sessionStorage)
      .filter((key) =>
        FUNCTIONAL_SESSION_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
      )
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Storage can be blocked by the browser; then nothing was saved either.
  }
};

// deleteAnalyticsCookies removes _ga, _ga_<id>, _gid and _gat* on this host
// and on every parent domain (e.g. app.example.com, .app.example.com, .example.com).
export const deleteAnalyticsCookies = () => {
  if (typeof document === "undefined") {
    return;
  }
  const names = document.cookie
    .split("; ")
    .map((part) => part.split("=")[0])
    .filter((name) => /^(_ga($|_)|_gid$|_gat)/.test(name));
  if (names.length === 0) {
    return;
  }

  const labels = window.location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < labels.length - 1; i += 1) {
    const domain = labels.slice(i).join(".");
    domains.push(`; domain=${domain}`, `; domain=.${domain}`);
  }

  const expired = "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  names.forEach((name) => {
    domains.forEach((domain) => {
      document.cookie = `${name}${expired}${domain}`;
    });
  });
};

// linkCookieConsent attaches this browser's choices to the signed-in user
// (registered or guest). It is skipped when nobody is signed in in this browser,
// and a 401 or any other error is ignored.
// Returns true when the API linked the choice, false otherwise, so the
// caller can try again later (for example after the user signs in again).
export const linkCookieConsent = async () => {
  if (!useUsersStore().getUserData()) {
    return false;
  }
  const { apiUrl } = useRuntimeConfig().public;
  try {
    await $fetch(`${apiUrl}/cookie-consents/link`, {
      method: "POST",
      credentials: "include",
    });
    return true;
  } catch {
    // Not signed in yet: the choice is linked on a later try.
    return false;
  }
};

// saveCookieChoice sends the choice to the API, which records it and sets
// the jovvix_consent cookie. The API decides the version; only the
// categories are sent. Optional data that is no longer allowed is removed.
export const saveCookieChoice = async ({ functional, analytics }) => {
  const config = useCookieConsentConfig().value;
  const { apiUrl } = useRuntimeConfig().public;
  const response = await $fetch(`${apiUrl}/cookie-consents`, {
    method: "POST",
    credentials: "include",
    body: { functional: functional === true, analytics: analytics === true },
  });

  const saved = response?.data;
  // Use the API's reply: it is exactly the choice just saved, so it applies at
  // once even if this page can still read an older cookie. The page's cookie
  // is used only when the reply has no categories. With neither, nothing is
  // allowed.
  if (saved?.categories && typeof saved.categories === "object") {
    // The policy version changed while this page was open: follow the API's
    // version, or the new choice would look out of date until a reload.
    if (saved.version && saved.version !== config.version) {
      useCookieConsentConfig().value = { ...config, version: saved.version };
    }
    useCookieChoice().value = {
      v: saved.version ?? config.version,
      c: saved.categories,
    };
  } else {
    useCookieChoice().value = readCookieChoice() || {
      v: config.version,
      c: { functional: false, analytics: false },
    };
  }
  useCookieBannerOpen().value = false;
  clearOptional();
  linkCookieConsent();
  return saved;
};
