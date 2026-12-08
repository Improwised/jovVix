import { useUsersStore } from "~~/store/users";
import { forgetConsentAccepted } from "@/composables/consent";

export const CONSENT_REQUIRED = "consent_required";

// A one-time note for the join page, set when a guest is sent there because
// they must agree again. Page state only (never localStorage or
// sessionStorage); the join page clears it.
export const POLICY_UPDATED_NOTE =
  "The privacy policy was updated. Please agree to continue.";
export const useConsentNote = () => useState("consent-note", () => "");

export const isConsentRequired = (error) =>
  error?.data?.message === CONSENT_REQUIRED;

// handleConsentRequired sends a registered user to the consent page and a
// guest to the join page, where guests agree before joining.
// Pass isRegistered when the page already asked the API who is signed in;
// otherwise the saved user data decides (it can be empty or out of date).
// Several requests can fail at once, so it does nothing when the user is
// already on the page it would send them to.
export const handleConsentRequired = (isRegistered) => {
  // The API says consent is missing, so the "already agreed" answer the
  // consent middleware remembered is out of date.
  forgetConsentAccepted();
  const { getUserData } = useUsersStore();
  const registered = isRegistered ?? getUserData()?.role === "admin-user";
  const route = useRoute();
  if (registered) {
    if (route.path === "/consent") return;
    navigateTo({
      path: "/consent",
      query: { next: route.fullPath },
    });
  } else {
    if (route.path === "/join") return;
    useConsentNote().value = POLICY_UPDATED_NOTE;
    // From a quiz (/join/play/<code>), keep the code so the guest only has
    // to agree and join again.
    const code = route.params?.code;
    navigateTo(code ? { path: "/join", query: { code } } : "/join");
  }
};

// readApiError only builds the message to show. The redirect to the consent
// page is done by plugins/consent-redirect.client.js.
export const readApiError = (error, fallback) => {
  if (isConsentRequired(error)) {
    return "Please accept the privacy policy to continue.";
  }
  return (
    error?.data?.data || error?.data?.message || error?.message || fallback
  );
};
