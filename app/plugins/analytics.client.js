// Cookie pop-up (COOKIE_FLOW): Google Analytics loads ONLY when
// a GA ID is configured (COOKIE_GA_ID) AND the visitor said yes to Analytics.
// GA is never in the page HTML. With no GA ID (open-source default) or the
// flow off, this plugin does nothing.
import { watch } from "vue";
import {
  deleteAnalyticsCookies,
  isAllowed,
  loadCookieConsentConfig,
  useCookieChoice,
  useCookieConsentConfig,
} from "@/composables/cookieConsent";

export const GA_SCRIPT_ID = "jovvix-google-analytics";
// Set once the Google tag has been set up for a GA ID in this page.
// How long Google keeps the _ga cookies: 13 months (395 days, in seconds), as
// the cookie notice says. Google's own default is 2 years.
export const GA_COOKIE_EXPIRES = 395 * 24 * 60 * 60;

export const GA_READY_FLAG = "__jovvixGaReady";

// enableAnalytics adds the Google tag once per page and lets it send data.
// Turned off and on again in the same page, it only lets it send again, so
// GA is not set up twice (no double page view).
export const enableAnalytics = (gaId) => {
  window[`ga-disable-${gaId}`] = false;
  if (window[GA_READY_FLAG] === gaId || document.getElementById(GA_SCRIPT_ID)) {
    return;
  }
  window[GA_READY_FLAG] = gaId;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", gaId, { cookie_expires: GA_COOKIE_EXPIRES });

  const script = document.createElement("script");
  script.id = GA_SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
  document.head.appendChild(script);
};

// disableAnalytics stops the Google tag from sending, removes it and
// deletes the _ga* cookies straight away.
export const disableAnalytics = (gaId) => {
  if (gaId) {
    window[`ga-disable-${gaId}`] = true;
  }
  document.getElementById(GA_SCRIPT_ID)?.remove();
  deleteAnalyticsCookies();
};

// applyAnalyticsChoice turns GA on or off for the current settings and choice.
export const applyAnalyticsChoice = (config, choice) => {
  if (!config?.enabled) {
    // Flow off: no change at all.
    return;
  }
  if (isAllowed(config, choice, "analytics")) {
    enableAnalytics(config.ga_id);
  } else {
    disableAnalytics(config.ga_id);
  }
};

export default defineNuxtPlugin(() => {
  // Unit tests use the helpers above directly; the running plugin would
  // call the real API and change localStorage for every other test.
  if (import.meta.test) {
    return;
  }
  const config = useCookieConsentConfig();
  const choice = useCookieChoice();

  // Do not make the app wait for the settings: the watch below applies them
  // as soon as they arrive. Until then GA stays off.
  applyAnalyticsChoice(config.value, choice.value);
  loadCookieConsentConfig();

  watch(
    [config, choice],
    () => applyAnalyticsChoice(config.value, choice.value),
    {
      deep: true,
    }
  );
});
