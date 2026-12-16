import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUsersStore } from "../../store/users";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import {
  COOKIE_CONSENT_COOKIE,
  hasConsent,
  isAllowed,
  loadCookieConsentConfig,
  needsChoice,
  parseCookieChoice,
  saveCookieChoice,
  useCookieChoice,
  useCookieConsentConfig,
} from "../../composables/cookieConsent";
import { createSettleWhenLoaded } from "../../plugins/cookie-storage-guard.client";
import {
  createGuardedStorage,
  shouldBlockWrite,
} from "../../composables/cookieStorage";
import {
  applyAnalyticsChoice,
  GA_COOKIE_EXPIRES,
  GA_READY_FLAG,
  GA_SCRIPT_ID,
} from "../../plugins/analytics.client";

// Point the API at a relative path so registerEndpoint can answer the calls.
mockNuxtImport("useRuntimeConfig", (original) => {
  return () => {
    const runtimeConfig = original();
    return {
      ...runtimeConfig,
      public: { ...runtimeConfig.public, apiUrl: "/test-api" },
    };
  };
});

const GA_ID = "G-TEST1234";
const enabledConfig = {
  enabled: true,
  loaded: true,
  version: "2",
  ga_id: GA_ID,
  privacy_url: "https://example.com/privacy",
};

const choiceOf = (functional, analytics, v = "2") => ({
  v,
  c: { functional, analytics },
  t: "2026-11-25T10:00:00Z",
});

const setCookie = (name, value) => {
  document.cookie = `${name}=${value}; path=/`;
};
const removeCookie = (name) => {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
};
const cookieNames = () =>
  document.cookie
    .split("; ")
    .filter(Boolean)
    .map((part) => part.split("=")[0]);

let configReply = () => ({ status: "success", data: { enabled: false } });
registerEndpoint("/test-api/cookie-consents/config", () => configReply());

// Save: remember the body and set the cookie like the real API does.
// With saveSetsCookie false the page cannot see the new cookie (for example it
// was set for another domain), so an old readable cookie stays.
let savedBodies = [];
let saveSetsCookie = true;
// The mock server keeps the raw JSON body on the event (h3's readBody
// cannot be used here because of an h3 version mismatch in the test runner).
const jsonBody = async (event) => {
  const raw = event._requestBody;
  return typeof raw === "string" ? JSON.parse(raw) : new Response(raw).json();
};
registerEndpoint("/test-api/cookie-consents", {
  method: "POST",
  handler: async (event) => {
    const body = await jsonBody(event);
    savedBodies.push(body);
    const choice = choiceOf(body.functional, body.analytics);
    if (saveSetsCookie) {
      setCookie(
        COOKIE_CONSENT_COOKIE,
        encodeURIComponent(JSON.stringify(choice))
      );
    }
    return {
      status: "success",
      data: { version: "2", categories: choice.c, action: "given" },
    };
  },
});

let linkCalls = 0;
registerEndpoint("/test-api/cookie-consents/link", {
  method: "POST",
  handler: () => {
    linkCalls += 1;
    throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
  },
});

const reset = () => {
  useCookieConsentConfig().value = { enabled: false, loaded: false };
  useCookieChoice().value = null;
  [COOKIE_CONSENT_COOKIE, "_ga", "_ga_TEST1234"].forEach(removeCookie);
  localStorage.clear();
  document.getElementById(GA_SCRIPT_ID)?.remove();
  delete window[`ga-disable-${GA_ID}`];
  delete window[GA_READY_FLAG];
  savedBodies = [];
  saveSetsCookie = true;
  linkCalls = 0;
};

describe("parseCookieChoice", () => {
  it("reads a URL-encoded JSON choice", () => {
    const choice = choiceOf(true, false);
    const raw = encodeURIComponent(JSON.stringify(choice));
    expect(parseCookieChoice(raw)).toEqual(choice);
  });

  it("returns null for a missing or broken cookie", () => {
    expect(parseCookieChoice("")).toBeNull();
    expect(parseCookieChoice("not-json")).toBeNull();
    expect(parseCookieChoice(encodeURIComponent("{}"))).toBeNull();
  });
});

describe("isAllowed (default NO)", () => {
  it("is false when the flow is off", () => {
    expect(
      isAllowed({ enabled: false }, choiceOf(true, true), "functional")
    ).toBe(false);
  });

  it("is false when there is no choice", () => {
    expect(isAllowed(enabledConfig, null, "functional")).toBe(false);
  });

  it("is false for a choice made under an older policy version", () => {
    expect(
      isAllowed(enabledConfig, choiceOf(true, true, "1"), "functional")
    ).toBe(false);
  });

  it("is false for analytics when no GA ID is configured", () => {
    const noGA = { ...enabledConfig, ga_id: "" };
    expect(isAllowed(noGA, choiceOf(true, true), "analytics")).toBe(false);
  });

  it("follows the choice for the current version", () => {
    const choice = choiceOf(true, false);
    expect(isAllowed(enabledConfig, choice, "functional")).toBe(true);
    expect(isAllowed(enabledConfig, choice, "analytics")).toBe(false);
  });
});

describe("needsChoice", () => {
  afterEach(reset);

  it("is false when the flow is off", () => {
    expect(needsChoice()).toBe(false);
  });

  it("is true with the flow on and no choice, or an old version", () => {
    useCookieConsentConfig().value = enabledConfig;
    expect(needsChoice()).toBe(true);
    useCookieChoice().value = choiceOf(false, false, "1");
    expect(needsChoice()).toBe(true);
  });

  it("is false once a choice for the current version exists", () => {
    useCookieConsentConfig().value = enabledConfig;
    useCookieChoice().value = choiceOf(false, false);
    expect(needsChoice()).toBe(false);
  });
});

describe("loadCookieConsentConfig", () => {
  afterEach(reset);

  it("keeps only enabled=false when the flow is off", async () => {
    configReply = () => ({ status: "success", data: { enabled: false } });
    const config = await loadCookieConsentConfig();
    expect(config).toEqual({ enabled: false, loaded: true });
  });

  it("uses the choice sent by the API when the page cannot read the cookie", async () => {
    const choice = choiceOf(true, false);
    configReply = () => ({
      status: "success",
      data: { enabled: true, version: "2", ga_id: GA_ID, choice },
    });

    const config = await loadCookieConsentConfig();
    expect(config).not.toHaveProperty("choice");
    expect(useCookieChoice().value).toEqual(choice);
    expect(hasConsent("functional")).toBe(true);
  });

  it("prefers the API copy over an old cookie the page can read", async () => {
    // The page can read an "accept all" cookie, but the API sends "reject
    // all": when the two differ, the API copy wins.
    const old = choiceOf(true, true);
    setCookie(COOKIE_CONSENT_COOKIE, encodeURIComponent(JSON.stringify(old)));
    const latest = choiceOf(false, false);
    configReply = () => ({
      status: "success",
      data: { enabled: true, version: "2", ga_id: GA_ID, choice: latest },
    });

    await loadCookieConsentConfig();
    expect(useCookieChoice().value).toEqual(latest);
    expect(hasConsent("analytics")).toBe(false);
  });

  it("ignores a broken API copy and reads the page's own cookie", async () => {
    const own = choiceOf(true, false);
    setCookie(COOKIE_CONSENT_COOKIE, encodeURIComponent(JSON.stringify(own)));
    configReply = () => ({
      status: "success",
      data: { enabled: true, version: "2", choice: { v: "2" } },
    });

    await loadCookieConsentConfig();
    expect(useCookieChoice().value).toEqual(own);
  });

  it("loads the settings and reads the choice cookie", async () => {
    configReply = () => ({
      status: "success",
      data: { enabled: true, version: "2", ga_id: GA_ID, privacy_url: "x" },
    });
    const choice = choiceOf(true, false);
    setCookie(
      COOKIE_CONSENT_COOKIE,
      encodeURIComponent(JSON.stringify(choice))
    );

    const config = await loadCookieConsentConfig();
    expect(config.enabled).toBe(true);
    expect(config.version).toBe("2");
    expect(useCookieChoice().value).toEqual(choice);
    expect(hasConsent("functional")).toBe(true);
    expect(hasConsent("analytics")).toBe(false);
  });
});

describe("saveCookieChoice", () => {
  beforeEach(() => {
    reset();
    useCookieConsentConfig().value = enabledConfig;
  });
  afterEach(reset);

  it("sends only the categories and follows the new cookie", async () => {
    await saveCookieChoice({ functional: true, analytics: false });
    expect(savedBodies).toEqual([{ functional: true, analytics: false }]);
    expect(hasConsent("functional")).toBe(true);
    expect(hasConsent("analytics")).toBe(false);
  });

  it("follows the API reply, not an old cookie the page can still read", async () => {
    const old = choiceOf(true, true);
    setCookie(COOKIE_CONSENT_COOKIE, encodeURIComponent(JSON.stringify(old)));
    saveSetsCookie = false;

    await saveCookieChoice({ functional: false, analytics: false });
    expect(useCookieChoice().value).toEqual({
      v: "2",
      c: { functional: false, analytics: false },
    });
    expect(hasConsent("functional")).toBe(false);
    expect(hasConsent("analytics")).toBe(false);
  });

  it("follows a newer policy version from the API after saving", async () => {
    // The page loaded with version 1; the API was restarted with version 2.
    useCookieConsentConfig().value = { ...enabledConfig, version: "1" };

    await saveCookieChoice({ functional: true, analytics: true });

    expect(useCookieConsentConfig().value.version).toBe("2");
    expect(needsChoice()).toBe(false);
    expect(hasConsent("analytics")).toBe(true);
  });

  it("reject removes the optional data and keeps the necessary keys", async () => {
    localStorage.setItem("music-store", '{"music":true}');
    localStorage.setItem("ai-settings-store", '{"settings":{}}');
    localStorage.setItem("users-store", '{"username":"a"}');
    localStorage.setItem("session-store-play", "{}");
    setCookie("_ga", "GA1.1.1.1");
    setCookie("_ga_TEST1234", "GS2.1.s1");

    await saveCookieChoice({ functional: false, analytics: false });

    expect(localStorage.getItem("music-store")).toBeNull();
    expect(localStorage.getItem("ai-settings-store")).toBeNull();
    expect(localStorage.getItem("users-store")).not.toBeNull();
    expect(localStorage.getItem("session-store-play")).not.toBeNull();
    expect(cookieNames()).not.toContain("_ga");
    expect(cookieNames()).not.toContain("_ga_TEST1234");
    expect(cookieNames()).toContain(COOKIE_CONSENT_COOKIE);
  });

  it("links the choice for a signed-in user and ignores a 401", async () => {
    useUsersStore().setUserData({ username: "tester" });
    await saveCookieChoice({ functional: false, analytics: false });
    await vi.waitFor(() => expect(linkCalls).toBe(1));
    useUsersStore().setUserData(null);
  });

  it("does not call link when nobody is signed in", async () => {
    useUsersStore().setUserData(null);
    await saveCookieChoice({ functional: false, analytics: false });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(linkCalls).toBe(0);
  });
});

describe("storage guard rule", () => {
  it("never blocks when the flow is off", () => {
    expect(shouldBlockWrite("music-store", { enabled: false }, null)).toBe(
      false
    );
  });

  it("blocks the two functional keys without a functional yes", () => {
    expect(shouldBlockWrite("music-store", enabledConfig, null)).toBe(true);
    expect(
      shouldBlockWrite(
        "ai-settings-store",
        enabledConfig,
        choiceOf(false, true)
      )
    ).toBe(true);
  });

  it("never blocks necessary keys", () => {
    ["users-store", "session-store-play", "invitationCode-store"].forEach(
      (key) => {
        expect(shouldBlockWrite(key, enabledConfig, null)).toBe(false);
      }
    );
  });

  it("allows the functional keys after a functional yes", () => {
    expect(
      shouldBlockWrite("music-store", enabledConfig, choiceOf(true, false))
    ).toBe(false);
  });
});

describe("Preferences storage guard (music and AI stores)", () => {
  // A fake localStorage: records what really reaches storage.
  const setup = () => {
    const written = [];
    const fake = {
      getItem: () => null,
      setItem: (key, value) => written.push([key, value]),
    };
    const guard = createGuardedStorage(() => fake);
    let config = { enabled: false };
    let choice = null;
    const connect = (nextConfig, nextChoice) => {
      config = nextConfig;
      choice = nextChoice;
      guard.settle(
        () => config,
        () => choice
      );
    };
    const changeChoice = (nextChoice) => {
      choice = nextChoice;
      guard.flush();
    };
    return { guard, written, connect, changeChoice };
  };

  it("holds writes until the settings load, then saves them when the flow is off", () => {
    const { guard, written, connect } = setup();
    guard.storage.setItem("music-store", "a");
    guard.storage.setItem("music-store", "b");
    expect(written).toEqual([]);

    connect({ enabled: false }, null);
    // Flow off = same result as before: the last music value is saved.
    expect(written).toEqual([["music-store", "b"]]);
    guard.storage.setItem("music-store", "c");
    expect(written).toEqual([
      ["music-store", "b"],
      ["music-store", "c"],
    ]);
  });

  it("saves nothing with the flow on and no yes to Preferences", () => {
    const { guard, written, connect } = setup();
    guard.storage.setItem("ai-settings-store", "x");
    connect(enabledConfig, choiceOf(false, false));
    guard.storage.setItem("ai-settings-store", "y");
    expect(written).toEqual([]);
  });

  it("saves a setting changed before Accept once Preferences is allowed", () => {
    const { guard, written, connect, changeChoice } = setup();
    connect(enabledConfig, null);
    // The visitor turns music off before answering the pop-up.
    guard.storage.setItem("music-store", '{"music":false}');
    expect(written).toEqual([]);

    changeChoice(choiceOf(true, false));
    expect(written).toEqual([["music-store", '{"music":false}']]);
    // Not written twice.
    changeChoice(choiceOf(true, true));
    expect(written).toHaveLength(1);
  });

  it("saves held writes at once after an earlier yes", () => {
    const { guard, written, connect } = setup();
    guard.storage.setItem("music-store", "on");
    connect(enabledConfig, choiceOf(true, false));
    expect(written).toEqual([["music-store", "on"]]);
  });

  // A fake localStorage that keeps values, for settings saved before the
  // pop-up was turned on.
  const setupSaved = (saved) => {
    const store = new Map(Object.entries(saved));
    const guard = createGuardedStorage(() => ({
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, value),
    }));
    let choice = null;
    guard.settle(
      () => enabledConfig,
      () => choice
    );
    const removeAll = () => store.clear();
    const changeChoice = (nextChoice) => {
      choice = nextChoice;
      guard.flush();
    };
    return { guard, store, removeAll, changeChoice };
  };

  it("saves a setting saved before the pop-up again after Accept", () => {
    const { guard, store, removeAll, changeChoice } = setupSaved({
      "music-store": '{"music":true}',
    });
    guard.holdSaved(["music-store", "ai-settings-store"]);
    removeAll(); // clearOptional deletes it from the browser.
    expect(store.has("music-store")).toBe(false);

    changeChoice(choiceOf(true, false));
    expect(store.get("music-store")).toBe('{"music":true}');
    // Nothing was saved for a key that had no value.
    expect(store.has("ai-settings-store")).toBe(false);
  });

  it("keeps a newer change over the copied value", () => {
    const { guard, store, removeAll, changeChoice } = setupSaved({
      "music-store": '{"music":true}',
    });
    guard.holdSaved(["music-store"]);
    removeAll();
    guard.storage.setItem("music-store", '{"music":false}');

    changeChoice(choiceOf(true, false));
    expect(store.get("music-store")).toBe('{"music":false}');
  });

  it("does not save the copied value after a no", () => {
    const { guard, store, removeAll, changeChoice } = setupSaved({
      "music-store": '{"music":true}',
    });
    guard.holdSaved(["music-store"]);
    removeAll();

    changeChoice(choiceOf(false, false));
    expect(store.has("music-store")).toBe(false);
  });

  it("copies nothing when Preferences is already allowed", () => {
    const store = new Map([["music-store", "on"]]);
    const setItem = vi.fn();
    const guard = createGuardedStorage(() => ({
      getItem: (key) => store.get(key) ?? null,
      setItem,
    }));
    guard.settle(
      () => enabledConfig,
      () => choiceOf(true, false)
    );
    guard.holdSaved(["music-store"]);
    guard.flush();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("reads straight from storage", () => {
    const guard = createGuardedStorage(() => ({
      getItem: (key) => `value of ${key}`,
    }));
    expect(guard.storage.getItem("music-store")).toBe("value of music-store");
  });
});

describe("Google Analytics gate", () => {
  afterEach(reset);

  const gaScripts = () =>
    document.querySelectorAll(`script[src*="googletagmanager.com"]`);

  it("does nothing when the flow is off", () => {
    setCookie("_ga", "GA1.1.1.1");
    applyAnalyticsChoice({ enabled: false }, null);
    expect(gaScripts().length).toBe(0);
    // Flow off = no change: existing cookies are left alone.
    expect(cookieNames()).toContain("_ga");
  });

  it("does not load GA before a choice is made", () => {
    applyAnalyticsChoice(enabledConfig, null);
    expect(gaScripts().length).toBe(0);
  });

  it("does not load GA without a GA ID, even after accept", () => {
    applyAnalyticsChoice({ ...enabledConfig, ga_id: "" }, choiceOf(true, true));
    expect(gaScripts().length).toBe(0);
  });

  it("loads GA once after an analytics yes", () => {
    applyAnalyticsChoice(enabledConfig, choiceOf(false, true));
    applyAnalyticsChoice(enabledConfig, choiceOf(false, true));
    expect(gaScripts().length).toBe(1);
    expect(gaScripts()[0].getAttribute("src")).toContain(`id=${GA_ID}`);
    expect(window[`ga-disable-${GA_ID}`]).toBe(false);
  });

  it("tells GA to keep its cookies for 13 months, as the notice says", () => {
    window.dataLayer = [];
    applyAnalyticsChoice(enabledConfig, choiceOf(false, true));
    const config = window.dataLayer.find((entry) => entry[0] === "config");
    expect(config[1]).toBe(GA_ID);
    expect(config[2]).toEqual({ cookie_expires: 395 * 24 * 60 * 60 });
    expect(GA_COOKIE_EXPIRES).toBe(34128000);
  });

  it("sets GA up only once when Analytics is turned off and on again", () => {
    const configCalls = () =>
      (window.dataLayer || []).filter((entry) => entry[0] === "config").length;
    window.dataLayer = [];

    applyAnalyticsChoice(enabledConfig, choiceOf(false, true));
    applyAnalyticsChoice(enabledConfig, choiceOf(false, false));
    applyAnalyticsChoice(enabledConfig, choiceOf(false, true));

    expect(configCalls()).toBe(1);
    expect(window[`ga-disable-${GA_ID}`]).toBe(false);
  });

  it("withdrawing stops GA and deletes the _ga cookies", () => {
    applyAnalyticsChoice(enabledConfig, choiceOf(false, true));
    setCookie("_ga", "GA1.1.1.1");
    setCookie("_ga_TEST1234", "GS2.1.s1");

    applyAnalyticsChoice(enabledConfig, choiceOf(false, false));

    expect(gaScripts().length).toBe(0);
    expect(window[`ga-disable-${GA_ID}`]).toBe(true);
    expect(cookieNames()).not.toContain("_ga");
    expect(cookieNames()).not.toContain("_ga_TEST1234");
  });
});

describe("createSettleWhenLoaded (no optional data before the settings load)", () => {
  it("keeps holding the writes while the settings failed to load", () => {
    const settle = vi.fn();
    const clear = vi.fn();
    let config = { enabled: false, loaded: false };
    const run = createSettleWhenLoaded(() => config, settle, clear);

    run();
    expect(settle).not.toHaveBeenCalled();

    // A later retry works: release once, and clear what is not allowed.
    config = { enabled: true, loaded: true };
    run();
    run();
    expect(settle).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("releases without clearing when the flow is off", () => {
    const settle = vi.fn();
    const clear = vi.fn();
    const run = createSettleWhenLoaded(
      () => ({ enabled: false, loaded: true }),
      settle,
      clear
    );
    run();
    expect(settle).toHaveBeenCalledTimes(1);
    expect(clear).not.toHaveBeenCalled();
  });
});

describe("parseCookieChoice reads the cookie the API writes", () => {
  it("decodes %20 back to a space", () => {
    const raw = encodeURIComponent(
      JSON.stringify({ v: "v 2", c: { functional: true } })
    );
    expect(parseCookieChoice(raw).v).toBe("v 2");
  });
});
