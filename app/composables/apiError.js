import { useUsersStore } from "~~/store/users";

export const CONSENT_REQUIRED = "consent_required";

export const isConsentRequired = (error) =>
  error?.data?.message === CONSENT_REQUIRED;

// handleConsentRequired sends a registered user to the consent page and a
// guest to the join page, where guests agree before joining.
// Pass isRegistered when the page already asked the API who is signed in;
// otherwise the saved user data decides (it can be empty or out of date).
export const handleConsentRequired = (isRegistered) => {
  const { getUserData } = useUsersStore();
  const registered = isRegistered ?? getUserData()?.role === "admin-user";
  if (registered) {
    navigateTo({
      path: "/consent",
      query: { next: useRoute().fullPath },
    });
  } else {
    navigateTo("/join");
  }
};

export const readApiError = (error, fallback) => {
  if (isConsentRequired(error)) {
    handleConsentRequired();
    return "Please accept the privacy policy to continue.";
  }
  return (
    error?.data?.data || error?.data?.message || error?.message || fallback
  );
};
