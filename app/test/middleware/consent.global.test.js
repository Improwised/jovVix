import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import consentMiddleware, {
  resetUserLookup,
} from "../../middleware/consent.global";
import {
  forgetConsentAccepted,
  useConsentConfig,
} from "../../composables/consent";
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

// Who the API says is signed in when the saved user data is empty.
const { whoMock } = vi.hoisted(() => ({ whoMock: { role: null, calls: 0 } }));
vi.mock("../../composables/auth", () => ({
  setUserDataStore: async () => {
    whoMock.calls += 1;
    const { useUsersStore: store } = await import("~~/store/users");
    store().setUserData(whoMock.role ? { role: whoMock.role } : null);
  },
}));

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
// A signed-in user: saved in the store, and the API agrees.
const signIn = (role) => {
  useUsersStore().setUserData({ role });
  whoMock.role = role;
};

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
  whoMock.role = null;
  whoMock.calls = 0;
  resetUserLookup();
  forgetConsentAccepted();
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

  it("loads the consent page fresh when sending a user there on the first page load", async () => {
    signIn("admin-user");
    const nuxtApp = useNuxtApp();
    const wasHydrating = nuxtApp.isHydrating;
    nuxtApp.isHydrating = true;
    try {
      await consentMiddleware(route("/admin"));
    } finally {
      nuxtApp.isHydrating = wasHydrating;
    }
    expect(navigateToMock).toHaveBeenCalledWith(
      { path: "/consent", query: { next: "/admin" } },
      { external: true }
    );
  });

  it("lets a registered user with consent through", async () => {
    signIn("admin-user");
    statusReply = () => ({ status: "success", data: { accepted: true } });
    await consentMiddleware(route("/admin/quiz"));
    expect(statusCalls).toBe(1);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("asks for the status only once after the user has agreed", async () => {
    signIn("admin-user");
    statusReply = () => ({ status: "success", data: { accepted: true } });
    await consentMiddleware(route("/admin/quiz"));
    await consentMiddleware(route("/admin/reports"));
    await consentMiddleware(route("/admin"));
    expect(statusCalls).toBe(1);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("asks again after the API said consent is required", async () => {
    signIn("admin-user");
    statusReply = () => ({ status: "success", data: { accepted: true } });
    await consentMiddleware(route("/admin/quiz"));
    // What handleConsentRequired does when the API refuses a request.
    forgetConsentAccepted();
    statusReply = () => ({ status: "success", data: { accepted: false } });
    await consentMiddleware(route("/admin/reports"));
    expect(statusCalls).toBe(2);
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/consent",
      query: { next: "/admin/reports" },
    });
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

  it("asks who is signed in when the saved user data is empty (right after login)", async () => {
    whoMock.role = "admin-user";
    await consentMiddleware(route("/admin/quiz/list-quiz"));
    expect(whoMock.calls).toBe(1);
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/consent",
      query: { next: "/admin/quiz/list-quiz" },
    });
  });

  it("asks only once per app load when nobody is signed in", async () => {
    await consentMiddleware(route("/admin/quiz"));
    await consentMiddleware(route("/admin/reports"));
    expect(whoMock.calls).toBe(1);
    expect(statusCalls).toBe(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("does not ask who is signed in when the consent flow is off", async () => {
    configReply = () => ({ status: "success", data: { enabled: false } });
    await consentMiddleware(route("/admin/quiz"));
    expect(whoMock.calls).toBe(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("does not trust a saved guest role from an earlier visit", async () => {
    // The browser played as a guest, then the user signed in: the API knows
    // better than the saved data.
    signIn("guest-user");
    whoMock.role = "admin-user"; // the API now says: registered user
    await consentMiddleware(route("/admin/quiz"));
    expect(whoMock.calls).toBe(1);
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/consent",
      query: { next: "/admin/quiz" },
    });
  });

  it("asks who is signed in only on the first check of an app load", async () => {
    whoMock.role = "admin-user";
    statusReply = () => ({ status: "success", data: { accepted: true } });
    await consentMiddleware(route("/admin/quiz"));
    await consentMiddleware(route("/admin/reports"));
    expect(whoMock.calls).toBe(1);
  });

  it("never sends a guest found by the lookup to the consent page", async () => {
    whoMock.role = "guest-user";
    await consentMiddleware(route("/admin/arrange/123"));
    expect(statusCalls).toBe(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });
});
