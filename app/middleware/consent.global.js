import { useUsersStore } from "~~/store/users";
import {
  getConsentStatus,
  isConsentAccepted,
  loadConsentConfig,
  markConsentAccepted,
} from "@/composables/consent";
import { setUserDataStore } from "@/composables/auth";

// Pages a signed-in user can always open, even without consent.
const openPaths = ["/", "/consent", "/recovery", "/verification", "/error"];
const openPrefixes = ["/account/", "/join"];

const isOpenPath = (path) =>
  openPaths.includes(path) ||
  openPrefixes.some((prefix) => path.startsWith(prefix));

// Sends a registered user who has not agreed to the current policy version
// to the consent page. Does nothing when the consent flow is off.
// Guests agree on the join page, so they are never sent here.
//
// The saved user data can be empty (right after login, the sidebar fills it a
// moment later) or out of date (a browser that played as a guest and then
// signed in still has the guest role saved). So on the first check of each
// app load we ask the API who is signed in before deciding.
let userLookedUp = false;
// Used by tests to start as a new app load.
export const resetUserLookup = () => {
  userLookedUp = false;
};

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server || isOpenPath(to.path)) {
    return;
  }

  const config = await loadConsentConfig();
  if (!config.enabled) {
    return;
  }

  const { getUserData } = useUsersStore();
  if (!userLookedUp) {
    userLookedUp = true;
    await setUserDataStore();
  }
  if (getUserData()?.role !== "admin-user") {
    return;
  }
  // Already known to have agreed in this app load: no need to ask again.
  if (isConsentAccepted()) {
    return;
  }

  try {
    const status = await getConsentStatus();
    if (status?.accepted) {
      markConsentAccepted();
    }
    if (status && !status.accepted) {
      const target = { path: "/consent", query: { next: to.fullPath } };
      // On the first page load the browser is still taking over the server's
      // HTML of the requested page. Switching to the consent page's layout
      // then keeps that page's layout classes and breaks the layout, so load
      // the consent page fresh and let the server render it with its layout.
      if (useNuxtApp().isHydrating) {
        return navigateTo(target, { external: true });
      }
      return navigateTo(target);
    }
  } catch (error) {
    // The API still refuses unconsented calls, so let the page load.
    console.log("unable to read consent status", error.message);
  }
});
