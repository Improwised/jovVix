import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import consentMiddleware from "../../middleware/consent.global";
import { useConsentConfig } from "../../composables/consent";
import { useUsersStore } from "~~/store/users";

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

// Record where the middleware tries to go instead of really navigating.
const { navigateToMock } = vi.hoisted(() => ({
  navigateToMock: vi.fn((target) => target),
}));
mockNuxtImport("navigateTo", () => navigateToMock);

let configCalls = 0;
let configReply = () => ({ status: "success", data: { enabled: true } });
registerEndpoint("/test-api/consents/config", () => {
  configCalls += 1;
  return configReply();
});

let statusCalls = 0;
let statusReply = () => ({ status: "success", data: { accepted: false } });
registerEndpoint("/test-api/consents/status", () => {
  statusCalls += 1;
  return statusReply();
});

const route = (path) => ({ path, fullPath: path });
const signIn = (role) => useUsersStore().setUserData({ role });

beforeEach(() => {
  navigateToMock.mockClear();
  configCalls = 0;
  statusCalls = 0;
  configReply = () => ({
    status: "success",
    data: { enabled: true, version: "4" },
  });
  statusReply = () => ({ status: "success", data: { accepted: false } });
  useConsentConfig().value = { enabled: false, loaded: false };
  useUsersStore().setUserData(null);
});

describe("consent gate middleware", () => {
  it("sends a registered user without consent to the consent page", async () => {
    signIn("admin-user");
    await consentMiddleware(route("/admin/quiz"));
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/consent",
      query: { next: "/admin/quiz" },
    });
  });

  it("lets a registered user with consent through", async () => {
    signIn("admin-user");
    statusReply = () => ({ status: "success", data: { accepted: true } });
    await consentMiddleware(route("/admin/quiz"));
    expect(statusCalls).toBe(1);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("skips guests without asking the API", async () => {
    signIn("guest-user");
    await consentMiddleware(route("/admin/quiz"));
    expect(statusCalls).toBe(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it.each(["/", "/consent", "/join", "/join/play/123456", "/account/login"])(
    "always opens %s without asking the API",
    async (path) => {
      signIn("admin-user");
      await consentMiddleware(route(path));
      expect(configCalls).toBe(0);
      expect(statusCalls).toBe(0);
      expect(navigateToMock).not.toHaveBeenCalled();
    }
  );

  it("does nothing when the consent flow is off", async () => {
    signIn("admin-user");
    configReply = () => ({ status: "success", data: { enabled: false } });
    await consentMiddleware(route("/admin/quiz"));
    expect(statusCalls).toBe(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("lets the page load when the status call fails", async () => {
    signIn("admin-user");
    statusReply = () => {
      throw new Error("server down");
    };
    await consentMiddleware(route("/admin/quiz"));
    // $fetch retries a failed GET once, so the status may be asked twice.
    expect(statusCalls).toBeGreaterThan(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });
});
