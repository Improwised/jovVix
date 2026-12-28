// Text shown in the cookie pop-up (COOKIE_FLOW). Change the wording here only.

export const COOKIE_BANNER_TITLE = "Cookie settings";

export const COOKIE_BANNER_TEXT =
  "We use cookies and similar storage to keep jovVix secure and working. With your permission, we'd also like to remember your preferences and see how jovVix is used, so we can improve it. We don't use cookies for advertising, and we never sell your data. You can change your choice at any time.";

export const COOKIE_PRIVACY_LINK_TEXT = "Read our Privacy Policy";

// Shown only when the API sends shared_with (COOKIE_ALLOWED_ORIGINS is set),
// naming the other websites that use the same choice, e.g. "example.com".
export const COOKIE_SHARED_NOTE = (sites) =>
  `Your choice also applies on ${sites.join(" and ")}.`;

// Link text at the end of each category's details. Shown only when the API
// sends policy_url (COOKIE_POLICY_URL); empty means no link.
export const COOKIE_FULL_LIST_TEXT = "See the full list in our Privacy Policy";

export const COOKIE_BUTTONS = {
  acceptAll: "Accept all",
  rejectAll: "Reject all",
  customize: "Customize",
  save: "Save my choices",
  settings: "Cookie settings",
  details: "Details",
  hideDetails: "Hide details",
  close: "Close cookie settings",
};

export const COOKIE_STATUS = {
  alwaysOn: "Always on",
  on: "On",
  off: "Off",
};

// Keys of the browser storage items that need a "yes" to Preferences (functional).
export const FUNCTIONAL_STORAGE_KEYS = ["music-store", "ai-settings-store"];

// Items kept for this browser tab only (sessionStorage) that also need a "yes" to
// Preferences: the avatar colour picked for a quiz and the "ceremony already watched" note
// of each quiz. Keys that start with one of these are removed on a "no".
// They are written through composables/stageMemory.js.
export const FUNCTIONAL_SESSION_KEY_PREFIXES = [
  "jv-stage-avatar",
  "jv-curtain-",
];

// One entry per category. "required" categories are always on and cannot be switched off.
// The keys (necessary / functional / analytics) are what the API stores; only the text is shown.
export const COOKIE_CATEGORIES = [
  {
    key: "necessary",
    required: true,
    title: "Necessary",
    summary: "Keeps you signed in, protects forms and runs live quizzes.",
    what: "Login and guest session cookies, the form security cookie, quiz progress, your invitation code and answers, and this cookie choice (jovvix_consent, with a random browser ID in jovvix_consent_id).",
    why: "jovVix cannot sign you in, run a quiz or remember this choice without them.",
    howLong:
      "Session cookies end when you sign out or close the browser; your cookie choice is kept for 12 months.",
    note: "The page font is loaded from Google Fonts, so Google receives your IP address when a page loads.",
  },
  {
    key: "functional",
    required: false,
    title: "Preferences",
    summary:
      "Remembers your music and AI quiz settings on this device, and your avatar colour and watched winners' ceremony during a quiz.",
    what: "Your music on/off setting and your AI quiz settings (provider, address and model; never your API key), saved in this browser. For this browser tab only: the avatar colour you picked for a quiz, and a note that you have already watched a quiz's winners' ceremony.",
    why: "So you don't have to set them again next time. Without it, everything still works; the settings are just forgotten when you reload, your avatar goes back to the default colour and the ceremony plays again.",
    howLong:
      "Until you clear your browser data or turn this off. The avatar colour and the ceremony note end when you close the tab.",
  },
  {
    key: "analytics",
    required: false,
    // Shown only when a Google Analytics ID is configured (COOKIE_GA_ID).
    needsGA: true,
    title: "Analytics",
    summary:
      "Helps us see which pages are used so we can improve jovVix (Google Analytics).",
    what: "Google Analytics cookies (_ga, _ga_<id>) and visit data such as pages viewed, device and approximate location, sent to Google.",
    why: "To understand how jovVix is used and make it better.",
    howLong: "Up to 13 months, or until you turn this off.",
  },
];

// Extra notice for people joining a quiz as a guest (/join).
export const GUEST_NOTICE =
  "Joining as a guest: we store the name and avatar you choose, your answers and your score for this quiz.";

// TODO: CTO to decide how long guest data is kept. Leave empty until decided;
// the retention sentence is shown only when this has a value.
export const GUEST_DATA_RETENTION = "";
