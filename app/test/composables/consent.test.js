import { afterEach, describe, expect, it } from "vitest";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import {
  consentTextParts,
  DEFAULT_SIGNUP_TEXT,
  loadConsentConfig,
  useConsentConfig,
} from "../../composables/consent";

// Point the API at a relative path so registerEndpoint can answer the call
// instead of a real API server.
mockNuxtImport("useRuntimeConfig", (original) => {
  return () => {
    const runtimeConfig = original();
    return {
      ...runtimeConfig,
      public: { ...runtimeConfig.public, apiUrl: "/test-api" },
    };
  };
});

let endpointCalls = 0;
let endpointReply = () => ({ status: "success", data: { enabled: false } });
registerEndpoint("/test-api/consents/config", () => {
  endpointCalls += 1;
  return endpointReply();
});

const config = {
  enabled: true,
  terms_url: "https://example.com/terms",
  privacy_url: "https://example.com/privacy",
};

describe("consentTextParts", () => {
  it("uses the default text when the setting is empty", () => {
    const parts = consentTextParts("", config, DEFAULT_SIGNUP_TEXT);
    expect(parts).toEqual([
      { type: "text", text: "I have read and agree to the " },
      { type: "link", label: "Terms of Use", href: config.terms_url },
      { type: "text", text: " and the " },
      { type: "link", label: "Privacy Policy", href: config.privacy_url },
      { type: "text", text: "." },
    ]);
  });

  it("uses the configured text when set", () => {
    const parts = consentTextParts("Read {privacy}", config, "unused");
    expect(parts).toEqual([
      { type: "text", text: "Read " },
      { type: "link", label: "Privacy Policy", href: config.privacy_url },
    ]);
  });

  it("keeps unknown placeholders as plain text", () => {
    const parts = consentTextParts("Hello {name}", config, "unused");
    expect(parts).toEqual([{ type: "text", text: "Hello {name}" }]);
  });
});

describe("loadConsentConfig", () => {
  afterEach(() => {
    endpointCalls = 0;
    useConsentConfig().value = { enabled: false, loaded: false };
  });

  it("returns the config from the API when enabled", async () => {
    endpointReply = () => ({
      status: "success",
      data: { ...config, version: "1" },
    });

    const result = await loadConsentConfig();
    expect(result.enabled).toBe(true);
    expect(result.version).toBe("1");
    expect(result.terms_url).toBe(config.terms_url);
  });

  it("calls the API only once", async () => {
    endpointReply = () => ({ status: "success", data: { enabled: false } });

    await loadConsentConfig();
    await loadConsentConfig();
    expect(endpointCalls).toBe(1);
  });

  it("treats a failed call as not enabled", async () => {
    endpointReply = () => {
      throw new Error("down");
    };

    const result = await loadConsentConfig();
    expect(result.enabled).toBe(false);
  });

  it("keeps a loaded config when a call made at the same time fails", async () => {
    // Two parts of the page load the settings together: the first answer is
    // good, the second fails a moment later.
    let call = 0;
    endpointReply = async () => {
      call += 1;
      if (call === 1) {
        return { status: "success", data: { ...config, version: "1" } };
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
      throw new Error("timeout");
    };

    await Promise.all([loadConsentConfig(), loadConsentConfig()]);
    expect(useConsentConfig().value).toMatchObject({
      enabled: true,
      loaded: true,
    });
  });

  it("tries again after a failed call", async () => {
    endpointReply = () => {
      throw new Error("down");
    };
    await loadConsentConfig();
    const callsAfterFailure = endpointCalls;

    endpointReply = () => ({
      status: "success",
      data: { ...config, version: "1" },
    });
    const result = await loadConsentConfig();
    expect(result.enabled).toBe(true);
    expect(endpointCalls).toBe(callsAfterFailure + 1);
  });
});
