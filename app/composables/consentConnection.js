// A live quiz runs over a websocket. When the user has not agreed to the
// current policy version (for example CONSENT_POLICY_VERSION changed during
// the quiz), the API refuses the websocket with 403 consent_required. A
// browser never shows a page the status of a failed websocket, so the page
// only sees "connection closed" and would show a connection error.
//
// redirectIfConsentMissing asks the API before that error is shown. When
// consent is missing it sends the user to agree (registered users to
// /consent, guests to /join with a short note) and returns true, so the page
// shows no connection error. With the flow off, or when the check itself
// fails, it returns false and the page behaves exactly as before.
import { handleConsentRequired } from "@/composables/apiError";
import { getConsentStatus, loadConsentConfig } from "@/composables/consent";

export const redirectIfConsentMissing = async () => {
  try {
    const config = await loadConsentConfig();
    if (!config?.enabled) return false;
    const status = await getConsentStatus();
    if (status?.accepted !== false) return false;
  } catch {
    // Can't tell: treat it as a real connection problem.
    return false;
  }
  handleConsentRequired();
  return true;
};
