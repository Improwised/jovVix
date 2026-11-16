export const DEFAULT_SIGNUP_TEXT =
  "I have read and agree to the {terms} and the {privacy}.";
export const DEFAULT_JOIN_TEXT =
  "By joining you agree to the {terms} and the {privacy}.";

export const useConsentConfig = () =>
  useState("consent-config", () => ({ enabled: false, loaded: false }));

// loadConsentConfig reads the consent settings from the API once.
// If the call fails the flow is treated as not enabled.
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
    consentConfig.value = { enabled: false, loaded: true };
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
