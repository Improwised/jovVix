import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import {
  CONSENT_REQUIRED,
  handleConsentRequired,
  isConsentRequired,
  POLICY_UPDATED_NOTE,
  readApiError,
  useConsentNote,
} from "../../composables/apiError";
import {
  isConsentAccepted,
  markConsentAccepted,
} from "../../composables/consent";
import { useUsersStore } from "~~/store/users";

// Record where the app tries to go instead of really navigating.
const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }));
mockNuxtImport("navigateTo", () => navigateToMock);
const currentRoute = vi.hoisted(() => ({
  path: "/admin/quiz",
  fullPath: "/admin/quiz",
  params: {},
}));
mockNuxtImport("useRoute", () => () => currentRoute);

const consentError = { data: { message: CONSENT_REQUIRED } };

beforeEach(() => {
  navigateToMock.mockClear();
  currentRoute.path = "/admin/quiz";
  currentRoute.fullPath = "/admin/quiz";
  currentRoute.params = {};
  useUsersStore().setUserData(null);
  useConsentNote().value = "";
});

describe("isConsentRequired", () => {
  it("is true for a consent_required error", () => {
    expect(isConsentRequired(consentError)).toBe(true);
  });

  it("is false for other errors and empty values", () => {
    expect(isConsentRequired({ data: { message: "not found" } })).toBe(false);
    expect(isConsentRequired({ message: CONSENT_REQUIRED })).toBe(false);
    expect(isConsentRequired(null)).toBe(false);
    expect(isConsentRequired(undefined)).toBe(false);
  });
});

describe("handleConsentRequired", () => {
  it("sends a registered user to the consent page and remembers the page", () => {
    useUsersStore().setUserData({ role: "admin-user" });
    handleConsentRequired();
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/consent",
      query: { next: "/admin/quiz" },
    });
  });

  it("sends a guest to the join page", () => {
    useUsersStore().setUserData({ role: "guest-user" });
    handleConsentRequired();
    expect(navigateToMock).toHaveBeenCalledWith("/join");
  });

  it("tells the guest why, and keeps the quiz code when sent from a quiz", () => {
    useUsersStore().setUserData({ role: "guest-user" });
    currentRoute.path = "/join/play/123456";
    currentRoute.fullPath = "/join/play/123456";
    currentRoute.params = { code: "123456" };
    handleConsentRequired();
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/join",
      query: { code: "123456" },
    });
    expect(useConsentNote().value).toBe(POLICY_UPDATED_NOTE);
  });

  it("leaves no note for a registered user", () => {
    useUsersStore().setUserData({ role: "admin-user" });
    handleConsentRequired();
    expect(useConsentNote().value).toBe("");
  });

  it("sends an unknown user to the join page", () => {
    handleConsentRequired();
    expect(navigateToMock).toHaveBeenCalledWith("/join");
  });

  it("trusts the role the page passes in over the saved user data", () => {
    // Saved data is empty (cleared storage) but the page knows it is a
    // registered user: go to the consent page, not back to /join.
    handleConsentRequired(true);
    expect(navigateToMock).toHaveBeenCalledWith({
      path: "/consent",
      query: { next: "/admin/quiz" },
    });

    navigateToMock.mockClear();
    useUsersStore().setUserData({ role: "admin-user" });
    handleConsentRequired(false);
    expect(navigateToMock).toHaveBeenCalledWith("/join");
  });
});

describe("handleConsentRequired guards", () => {
  it("does not redirect again when already on the consent page", () => {
    useUsersStore().setUserData({ role: "admin-user" });
    currentRoute.path = "/consent";
    currentRoute.fullPath = "/consent?next=/admin";
    handleConsentRequired();
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("does not redirect a guest who is already on the join page", () => {
    currentRoute.path = "/join";
    handleConsentRequired(false);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("forgets that the user had agreed", () => {
    markConsentAccepted();
    handleConsentRequired(true);
    expect(isConsentAccepted()).toBe(false);
  });
});

describe("readApiError with consent", () => {
  it("returns the consent message without redirecting", () => {
    // The $fetch interceptor redirects; building a message must not.
    useUsersStore().setUserData({ role: "admin-user" });
    const message = readApiError(consentError, "fallback");
    expect(message).toBe("Please accept the privacy policy to continue.");
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("keeps normal errors unchanged and does not redirect", () => {
    const message = readApiError(
      { data: { data: "quiz not found", message: "error" } },
      "fallback"
    );
    expect(message).toBe("quiz not found");
    expect(navigateToMock).not.toHaveBeenCalled();
  });
});
