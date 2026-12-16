// Sign-in ends on the home page, which is open without consent. A user who
// withdrew consent would look signed in there and not know that the account is
// still going to be deleted.
//
// redirectIfAccountWillBeDeleted takes such a user to the consent page, which
// shows the date and lets them agree again. The API sends delete_on only for
// accounts it will delete, so everyone else stays on the home page. With the
// flow off it asks nothing.
import {
  getConsentStatus,
  isConsentAccepted,
  loadConsentConfig,
} from "@/composables/consent";

export const redirectIfAccountWillBeDeleted = async () => {
  const nuxtApp = useNuxtApp();
  const router = useRouter();
  const page = router.currentRoute.value.path;
  try {
    const config = await loadConsentConfig();
    if (!config?.enabled || isConsentAccepted()) return;
    const status = await nuxtApp.runWithContext(getConsentStatus);
    // The user may have opened another page while the API was asked.
    if (!status?.delete_on || router.currentRoute.value.path !== page) return;
  } catch {
    // Not signed in, or the API did not answer: stay on the page.
    return;
  }
  // A fresh load, so the server renders the consent page with its own layout
  // (see middleware/consent.global.js).
  await nuxtApp.runWithContext(() =>
    navigateTo({ path: "/consent", query: { next: "/" } }, { external: true })
  );
};
