import { afterEach, describe, expect, it } from "vitest";
import {
  mockNuxtImport,
  mountSuspended,
  registerEndpoint,
} from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import AppFooter from "~/components/common/AppFooter.vue";
import { useConsentConfig } from "../../composables/consent";
import {
  useCookieBannerOpen,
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

registerEndpoint("/test-api/consents/config", () => ({
  status: "success",
  data: { enabled: false },
}));
registerEndpoint("/test-api/cookie-consents/config", () => ({
  status: "success",
  data: { enabled: false },
}));

const consentOn = {
  enabled: true,
  loaded: true,
  terms_url: "https://example.com/terms",
  privacy_url: "https://example.com/privacy",
};
const cookieOn = {
  enabled: true,
  loaded: true,
  version: "1",
  privacy_url: "https://example.com/cookie-privacy",
};
const off = { enabled: false, loaded: true };

const mountFooter = async (consent, cookie) => {
  useConsentConfig().value = consent;
  useCookieConsentConfig().value = cookie;
  const wrapper = await mountSuspended(AppFooter);
  await flushPromises();
  return wrapper;
};

const has = (wrapper, name) =>
  wrapper.find(`[data-test='footer-${name}']`).exists();

describe("AppFooter: consent flow and cookie flow are independent", () => {
  afterEach(() => {
    useConsentConfig().value = { enabled: false, loaded: false };
    useCookieConsentConfig().value = { enabled: false, loaded: false };
    useCookieBannerOpen().value = false;
  });

  it("both off: no footer", async () => {
    const wrapper = await mountFooter(off, off);
    expect(wrapper.find("footer").exists()).toBe(false);
  });

  it("consent on, cookie off: Terms and Privacy only", async () => {
    const wrapper = await mountFooter(consentOn, off);
    expect(has(wrapper, "terms")).toBe(true);
    expect(has(wrapper, "privacy")).toBe(true);
    expect(has(wrapper, "cookie-settings")).toBe(false);
  });

  it("consent off, cookie on: Privacy (from cookie settings) and Cookie settings", async () => {
    const wrapper = await mountFooter(off, cookieOn);
    expect(has(wrapper, "terms")).toBe(false);
    expect(
      wrapper.find("[data-test='footer-privacy']").attributes("href")
    ).toBe(cookieOn.privacy_url);
    expect(has(wrapper, "cookie-settings")).toBe(true);
  });

  it("both on: Terms, Privacy and Cookie settings", async () => {
    const wrapper = await mountFooter(consentOn, cookieOn);
    expect(has(wrapper, "terms")).toBe(true);
    expect(
      wrapper.find("[data-test='footer-privacy']").attributes("href")
    ).toBe(consentOn.privacy_url);
    expect(has(wrapper, "cookie-settings")).toBe(true);
  });

  it("Cookie settings opens the cookie pop-up", async () => {
    const wrapper = await mountFooter(off, cookieOn);
    await wrapper.find("[data-test='footer-cookie-settings']").trigger("click");
    expect(useCookieBannerOpen().value).toBe(true);
  });
});
