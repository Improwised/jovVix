import { useUsersStore } from "~~/store/users";
import { getConsentStatus, loadConsentConfig } from "@/composables/consent";

// Pages a signed-in user can always open, even without consent.
const openPaths = ["/", "/consent", "/recovery", "/verification", "/error"];
const openPrefixes = ["/account/", "/join"];

const isOpenPath = (path) =>
  openPaths.includes(path) ||
  openPrefixes.some((prefix) => path.startsWith(prefix));

// Sends a registered user who has not agreed to the current policy version
// to the consent page. Does nothing when the consent flow is off.
// Guests agree on the join page, so they are never sent here.
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server || isOpenPath(to.path)) {
    return;
  }

  const { getUserData } = useUsersStore();
  if (getUserData()?.role !== "admin-user") {
    return;
  }

  const config = await loadConsentConfig();
  if (!config.enabled) {
    return;
  }

  try {
    const status = await getConsentStatus();
    if (status && !status.accepted) {
      return navigateTo({ path: "/consent", query: { next: to.fullPath } });
    }
  } catch (error) {
    // The API still refuses unconsented calls, so let the page load.
    console.log("unable to read consent status", error.message);
  }
});
