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

// enableAnalytics adds the Google tag once and lets it send data.
export const enableAnalytics = (gaId) => {
  window[`ga-disable-${gaId}`] = false;
  if (document.getElementById(GA_SCRIPT_ID)) {
    return;
  }
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", gaId);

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

export default defineNuxtPlugin(async () => {
  const config = useCookieConsentConfig();
  const choice = useCookieChoice();

  await loadCookieConsentConfig();
  applyAnalyticsChoice(config.value, choice.value);

  watch(
    [config, choice],
    () => applyAnalyticsChoice(config.value, choice.value),
    {
      deep: true,
    }
  );
});
