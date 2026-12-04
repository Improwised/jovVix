export const DEFAULT_SIGNUP_TEXT =
  "I have read and agree to the {terms} and the {privacy}.";
export const DEFAULT_JOIN_TEXT = "I agree to the {terms} and the {privacy}.";

export const useConsentConfig = () =>
  useState("consent-config", () => ({ enabled: false, loaded: false }));

// loadConsentConfig reads the consent settings from the API once.
// If the call fails the flow is treated as not enabled for now,
// and the next call tries again.
export const loadConsentConfig = async () => {
  const consentConfig = useConsentConfig();
  if (consentConfig.value.loaded) {
    return consentConfig.value;
  }

  const { apiUrl } = useRuntimeConfig().public;

  try {
    const response = await $fetch(`${apiUrl}/consents/config`, {
      method: "GET",
      credentials: "include",
    });
    consentConfig.value = {
      ...(response?.data?.enabled ? response.data : { enabled: false }),
      loaded: true,
    };
  } catch (error) {
    console.log("unable to read consent config", error.message);
    // Several parts of the page load the settings at the same time. If
    // another call has loaded them already, keep that answer.
    if (!consentConfig.value.loaded) {
      consentConfig.value = { enabled: false, loaded: false };
    }
  }

  return consentConfig.value;
};

// consentTextParts splits a consent sentence into plain text and link parts.
// {terms} and {privacy} become links to the configured URLs.
export const consentTextParts = (text, config, fallback) => {
  const source = text?.trim() ? text : fallback;
  const links = {
    terms: { label: "Terms of Use", href: config?.terms_url },
    privacy: { label: "Privacy Policy", href: config?.privacy_url },
  };

  return source
    .split(/(\{terms\}|\{privacy\})/)
    .filter((part) => part !== "")
    .map((part) => {
      const key = part.slice(1, -1);
      if (part.startsWith("{") && links[key]) {
        return { type: "link", ...links[key] };
      }
      return { type: "text", text: part };
    });
};

// The consent middleware asks the API once per app load. After the user is
// known to have agreed, it stops asking on every page change. The API still
// checks every request, so a version change or a withdrawal elsewhere comes
// back as consent_required, and handleConsentRequired then forgets this.
let consentAccepted = false;

export const isConsentAccepted = () => consentAccepted;

export const markConsentAccepted = () => {
  consentAccepted = true;
};

export const forgetConsentAccepted = () => {
  consentAccepted = false;
};

// getConsentStatus returns the consent status of the signed-in user.
export const getConsentStatus = async () => {
  const { apiUrl } = useRuntimeConfig().public;
  const response = await $fetch(`${apiUrl}/consents/status`, {
    method: "GET",
    credentials: "include",
  });
  return response?.data;
};

// giveConsent records consent for the current policy version.
// The API decides the user and the version; only the channel is sent.
export const giveConsent = async (channel) => {
  const { apiUrl } = useRuntimeConfig().public;
  const response = await $fetch(`${apiUrl}/consents`, {
    method: "POST",
    credentials: "include",
    body: { channel },
  });
  markConsentAccepted();
  return response;
};

// withdrawConsent records that the signed-in user withdrew consent.
export const withdrawConsent = async () => {
  forgetConsentAccepted();
  const { apiUrl } = useRuntimeConfig().public;
  return await $fetch(`${apiUrl}/consents/withdraw`, {
    method: "POST",
    credentials: "include",
  });
};
