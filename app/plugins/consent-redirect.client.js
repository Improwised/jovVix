import {
  CONSENT_REQUIRED,
  handleConsentRequired,
} from "@/composables/apiError";

// When the consent flow is on, the API refuses a signed-in user who has not
// agreed to the current policy version with 403 "consent_required". This
// plugin sends them to agree (registered users to /consent, guests to /join)
// from any call to our API, instead of each page handling it.
//
// It wraps window.fetch, because every API call goes through it: $fetch and
// useFetch (ofetch calls window.fetch on each request) and plain fetch() calls
// such as sending an answer. Only 403 answers from our API are read.
// With the flow off the API never sends this answer, so nothing changes.

// Pages that handle consent themselves, or must stay open without consent.
// Background calls on them (such as the active-session check) must not move
// the user away: the quiz buttons (home, /quizzes), the join page and the guest host
// name box each ask for consent in place. The game page (/join/play/...) is
// not listed, so a refused answer there sends the player to agree.
const selfHandledPaths = [
  "/",
  "/quizzes",
  "/join",
  "/consent",
  "/admin/arrange/new",
  "/recovery",
  "/verification",
  "/error",
];

export const handlesConsentItself = (path) =>
  selfHandledPaths.includes(path) || path.startsWith("/account/");

export const wrapFetchForConsent = (originalFetch, apiUrl, onRefused) => {
  return async (input, init) => {
    const response = await originalFetch(input, init);
    if (response?.status !== 403) {
      return response;
    }
    const url = typeof input === "string" ? input : input?.url || "";
    if (!apiUrl || !url.startsWith(apiUrl)) {
      return response;
    }
    let body = null;
    try {
      // A copy, so the caller can still read the response.
      body = await response.clone().json();
    } catch {
      return response;
    }
    if (body?.message === CONSENT_REQUIRED) {
      onRefused();
    }
    return response;
  };
};

export default defineNuxtPlugin((nuxtApp) => {
  const { apiUrl } = useRuntimeConfig().public;
  const router = useRouter();
  window.fetch = wrapFetchForConsent(window.fetch.bind(window), apiUrl, () => {
    if (handlesConsentItself(router.currentRoute.value.path)) return;
    nuxtApp.runWithContext(() => handleConsentRequired());
  });
});
