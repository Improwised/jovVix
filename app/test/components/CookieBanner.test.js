import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mockNuxtImport,
  mountSuspended,
  registerEndpoint,
} from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import { createError } from "h3";
import CookieBanner from "~/components/common/CookieBanner.vue";
import { useUsersStore } from "~~/store/users";
import {
  useCookieBannerOpen,
  useCookieChoice,
  useCookieConsentConfig,
} from "../../composables/cookieConsent";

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

// Change these to make the settings call fail (API down) or turn the flow on.
let configFails = false;
let configData = { enabled: false };
registerEndpoint("/test-api/cookie-consents/config", () => {
  if (configFails) {
    throw createError({ statusCode: 503, statusMessage: "unavailable" });
  }
  return { status: "success", data: configData };
});

let savedBodies = [];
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
    return {
      status: "success",
      data: {
        version: "2",
        categories: { functional: body.functional, analytics: body.analytics },
        action: "given",
      },
    };
  },
});

let linkCalls = 0;
// Set to true to make the next link calls fail like an expired session.
let linkFails = false;
registerEndpoint("/test-api/cookie-consents/link", {
  method: "POST",
  handler: () => {
    linkCalls += 1;
    if (linkFails) {
      throw createError({ statusCode: 401, statusMessage: "unauthenticated" });
    }
    return { status: "success", data: { linked: 1 } };
  },
});

const enabledConfig = (gaId = "") => ({
  enabled: true,
  loaded: true,
  version: "2",
  ga_id: gaId,
  privacy_url: "https://example.com/privacy",
});

// Unmount after each test so old banners do not keep watching the users store.
let mounted = [];
const mountBanner = async ({ config, choice = null, route = "/" }) => {
  useCookieConsentConfig().value = config;
  useCookieChoice().value = choice;
  const wrapper = await mountSuspended(CookieBanner, {
    route,
    global: { stubs: { teleport: true } },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
};

// The save goes through the mock server, so wait until the pop-up closes.
const waitForSave = async (wrapper) => {
  await vi.waitFor(async () => {
    await flushPromises();
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(false);
  });
};

describe("CookieBanner", () => {
  afterEach(() => {
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted = [];
    useCookieConsentConfig().value = { enabled: false, loaded: false };
    useCookieChoice().value = null;
    useCookieBannerOpen().value = false;
    useUsersStore().setUserData(null);
    savedBodies = [];
    linkCalls = 0;
    linkFails = false;
    configFails = false;
    configData = { enabled: false };
  });

  it("renders nothing and saves nothing when the flow is off", async () => {
    const wrapper = await mountBanner({
      config: { enabled: false, loaded: true },
    });
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(false);
    expect(savedBodies).toEqual([]);
  });

  it("shows the pop-up with three buttons on a first visit", async () => {
    const wrapper = await mountBanner({ config: enabledConfig() });
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(true);
    expect(wrapper.find("[data-test='cookie-accept-all']").exists()).toBe(true);
    expect(wrapper.find("[data-test='cookie-reject-all']").exists()).toBe(true);
    expect(wrapper.find("[data-test='cookie-customize']").exists()).toBe(true);
    expect(
      wrapper.find("[data-test='cookie-privacy-link']").attributes("href")
    ).toBe("https://example.com/privacy");
  });

  it("Accept all is the filled button; Reject all and Customize are the same size", async () => {
    const wrapper = await mountBanner({ config: enabledConfig() });
    const accept = wrapper.find("[data-test='cookie-accept-all']");
    const reject = wrapper.find("[data-test='cookie-reject-all']");
    const customize = wrapper.find("[data-test='cookie-customize']");
    expect(accept.text()).toBe("Accept all");
    expect(reject.text()).toBe("Reject all");
    expect(accept.classes()).toContain("bg-jv-yellow");
    expect(reject.classes()).toContain("bg-jv-white");
    // Same size and type classes: only the colour differs.
    const sizeClasses = (el) =>
      el.classes().filter((c) => !c.startsWith("bg-"));
    expect(sizeClasses(reject)).toEqual(sizeClasses(accept));
    expect(sizeClasses(customize)).toEqual(sizeClasses(accept));
  });

  it("shows the pop-up again for a choice under an older version", async () => {
    const wrapper = await mountBanner({
      config: enabledConfig(),
      choice: { v: "1", c: { functional: true, analytics: false } },
    });
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(true);
  });

  it("shows nothing on the page once a choice exists (no floating button)", async () => {
    const wrapper = await mountBanner({
      config: enabledConfig(),
      choice: { v: "2", c: { functional: false, analytics: false } },
    });
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(false);
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("opens with the current choice when Cookie settings is clicked", async () => {
    const wrapper = await mountBanner({
      config: enabledConfig("G-TEST1234"),
      choice: { v: "2", c: { functional: true, analytics: false } },
    });
    useCookieBannerOpen().value = true;
    await flushPromises();
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(true);
    expect(
      wrapper.find("[data-test='cookie-toggle-functional']").element.checked
    ).toBe(true);
    expect(
      wrapper.find("[data-test='cookie-toggle-analytics']").element.checked
    ).toBe(false);
  });

  it("Cookie settings can be closed without saving when a choice exists", async () => {
    const wrapper = await mountBanner({
      config: enabledConfig("G-TEST1234"),
      choice: { v: "2", c: { functional: true, analytics: false } },
    });
    useCookieBannerOpen().value = true;
    await flushPromises();
    await wrapper.find("[data-test='cookie-close']").trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(false);
    expect(useCookieBannerOpen().value).toBe(false);
    expect(savedBodies).toHaveLength(0);
  });

  it("a first-time visitor has no close button and must choose", async () => {
    const wrapper = await mountBanner({ config: enabledConfig("G-TEST1234") });
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(true);
    expect(wrapper.find("[data-test='cookie-close']").exists()).toBe(false);
  });

  it("Customize starts with nothing optional ticked and Necessary always on", async () => {
    const wrapper = await mountBanner({ config: enabledConfig("G-TEST1234") });
    await wrapper.find("[data-test='cookie-customize']").trigger("click");

    expect(wrapper.find("[data-test='cookie-toggle-necessary']").exists()).toBe(
      false
    );
    expect(wrapper.find("[data-test='cookie-status-necessary']").text()).toBe(
      "Always on"
    );
    expect(wrapper.find("[data-test='cookie-status-functional']").text()).toBe(
      "Off"
    );
    expect(
      wrapper.find("[data-test='cookie-toggle-functional']").element.checked
    ).toBe(false);
    expect(
      wrapper.find("[data-test='cookie-toggle-analytics']").element.checked
    ).toBe(false);
  });

  it("hides the Analytics row when no GA ID is configured", async () => {
    const wrapper = await mountBanner({ config: enabledConfig("") });
    await wrapper.find("[data-test='cookie-customize']").trigger("click");
    expect(
      wrapper.find("[data-test='cookie-toggle-functional']").exists()
    ).toBe(true);
    expect(wrapper.find("[data-test='cookie-toggle-analytics']").exists()).toBe(
      false
    );
  });

  it("Reject sends no to every optional category and closes", async () => {
    const wrapper = await mountBanner({ config: enabledConfig("G-TEST1234") });
    await wrapper.find("[data-test='cookie-reject-all']").trigger("click");
    await waitForSave(wrapper);
    expect(savedBodies).toEqual([{ functional: false, analytics: false }]);
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(false);
  });

  it("Accept all sends yes to every optional category", async () => {
    const wrapper = await mountBanner({ config: enabledConfig("G-TEST1234") });
    await wrapper.find("[data-test='cookie-accept-all']").trigger("click");
    await waitForSave(wrapper);
    expect(savedBodies).toEqual([{ functional: true, analytics: true }]);
  });

  it("Customize saves only what was ticked", async () => {
    const wrapper = await mountBanner({ config: enabledConfig("G-TEST1234") });
    await wrapper.find("[data-test='cookie-customize']").trigger("click");
    await wrapper.find("[data-test='cookie-toggle-functional']").setValue(true);
    await wrapper.find("[data-test='cookie-save']").trigger("click");
    await waitForSave(wrapper);
    expect(savedBodies).toEqual([{ functional: true, analytics: false }]);
  });

  it("Details shows what, why and how long for a category", async () => {
    const wrapper = await mountBanner({ config: enabledConfig() });
    await wrapper.find("[data-test='cookie-customize']").trigger("click");
    expect(
      wrapper.find("[data-test='cookie-detail-text-functional']").exists()
    ).toBe(false);
    await wrapper
      .find("[data-test='cookie-details-functional']")
      .trigger("click");
    const detail = wrapper.find("[data-test='cookie-detail-text-functional']");
    expect(detail.text()).toContain("What:");
    expect(detail.text()).toContain("How long:");
  });

  it("Details links to the cookie list only when COOKIE_POLICY_URL is set", async () => {
    const url = "https://example.com/privacy#cookies-tracking";
    const wrapper = await mountBanner({
      config: { ...enabledConfig(), policy_url: url },
    });
    await wrapper.find("[data-test='cookie-customize']").trigger("click");
    await wrapper
      .find("[data-test='cookie-details-necessary']")
      .trigger("click");
    const link = wrapper.find("[data-test='cookie-full-list-necessary']");
    expect(link.attributes("href")).toBe(url);
    expect(link.attributes("rel")).toContain("noopener");
  });

  it("names the sites that share the choice only when the API sends them", async () => {
    let wrapper = await mountBanner({
      config: { ...enabledConfig(), shared_with: ["example.com"] },
    });
    expect(wrapper.find("[data-test='cookie-shared-note']").text()).toBe(
      "Your choice also applies on example.com."
    );
    wrapper.unmount();

    wrapper = await mountBanner({ config: enabledConfig("G-TEST1234") });
    expect(wrapper.find("[data-test='cookie-shared-note']").exists()).toBe(
      false
    );
    // Nothing else in the pop-up claims another site either.
    await wrapper.find("[data-test='cookie-customize']").trigger("click");
    await wrapper
      .find("[data-test='cookie-details-analytics']")
      .trigger("click");
    expect(wrapper.text()).not.toContain("example.com");
  });

  it("shows no cookie-list link when COOKIE_POLICY_URL is empty", async () => {
    const wrapper = await mountBanner({ config: enabledConfig() });
    await wrapper.find("[data-test='cookie-customize']").trigger("click");
    await wrapper
      .find("[data-test='cookie-details-necessary']")
      .trigger("click");
    expect(
      wrapper.find("[data-test='cookie-full-list-necessary']").exists()
    ).toBe(false);
    expect(wrapper.text()).not.toContain("See the full list");
  });

  it("tries the settings again on the next page when they failed to load", async () => {
    configFails = true;
    const wrapper = await mountBanner({
      config: { enabled: false, loaded: false },
    });
    expect(useCookieConsentConfig().value.loaded).toBe(false);
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(false);

    configFails = false;
    configData = { enabled: true, version: "2", ga_id: "", privacy_url: "" };
    await useRouter().push("/quizzes");
    await vi.waitFor(async () => {
      await flushPromises();
      expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(true);
    });
  });

  it("does not ask for the settings again once they loaded", async () => {
    const wrapper = await mountBanner({ config: enabledConfig() });
    configData = { enabled: false };
    await useRouter().push("/quizzes");
    await flushPromises();
    expect(useCookieConsentConfig().value.enabled).toBe(true);
    expect(wrapper.find("[data-test='cookie-banner']").exists()).toBe(true);
  });

  it("shows the guest notice on the join page only", async () => {
    const join = await mountBanner({
      config: enabledConfig(),
      route: "/join",
    });
    expect(join.find("[data-test='cookie-guest-notice']").exists()).toBe(true);

    const home = await mountBanner({ config: enabledConfig(), route: "/" });
    expect(home.find("[data-test='cookie-guest-notice']").exists()).toBe(false);
  });

  describe("links the choice to the user after sign-in", () => {
    const savedChoice = { v: "2", c: { functional: false } };

    // The link call goes through the mock server, so wait for the count.
    const expectLinkCalls = async (count) => {
      await vi.waitFor(async () => {
        await flushPromises();
        expect(linkCalls).toBe(count);
      });
    };

    it("does not link while nobody is signed in", async () => {
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      await flushPromises();
      expect(linkCalls).toBe(0);
    });

    it("links once when the user appears after the page loaded", async () => {
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await expectLinkCalls(1);

      // The same user again (e.g. profile reloaded) does not link twice.
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await flushPromises();
      expect(linkCalls).toBe(1);
    });

    it("tries again for the same user when the link call failed", async () => {
      linkFails = true;
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await expectLinkCalls(1);
      // Let the failed call finish before the user signs in again.
      await flushPromises();

      // The user signs in again in the same tab: the link is tried again.
      linkFails = false;
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await expectLinkCalls(2);

      // Linked now, so the same user does not link a third time.
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await flushPromises();
      expect(linkCalls).toBe(2);
    });

    it("tries a failed link again on the next page", async () => {
      linkFails = true;
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      await expectLinkCalls(1);
      await flushPromises();

      // The visitor opens another page: the link is tried again.
      linkFails = false;
      await useRouter().push("/quizzes");
      await expectLinkCalls(2);

      // Linked now: more pages make no more link calls.
      await useRouter().push("/");
      await flushPromises();
      expect(linkCalls).toBe(2);
    });

    it("links every new guest from the join page (no username saved)", async () => {
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      useUsersStore().setUserData({ role: "guest-user", avatar: "Jade" });
      await expectLinkCalls(1);
      // A second guest joins in the same tab: also linked.
      useUsersStore().setUserData({ role: "guest-user", avatar: "Ryan" });
      await expectLinkCalls(2);
    });

    it("links again for a different user after sign-out", async () => {
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await expectLinkCalls(1);
      useUsersStore().setUserData(null);
      await flushPromises();
      useUsersStore().setUserData({ role: "guest-user" });
      await expectLinkCalls(2);
    });

    it("links on load when the user is already known", async () => {
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await mountBanner({ config: enabledConfig(), choice: savedChoice });
      await expectLinkCalls(1);
    });

    it("does not link when this browser has no choice yet", async () => {
      await mountBanner({ config: enabledConfig() });
      useUsersStore().setUserData({ role: "admin", username: "vanshi" });
      await flushPromises();
      expect(linkCalls).toBe(0);
    });
  });
});
