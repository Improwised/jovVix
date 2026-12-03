import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import {
  CONSENT_REQUIRED,
  handleConsentRequired,
  isConsentRequired,
  readApiError,
} from "../../composables/apiError";
import { useUsersStore } from "~~/store/users";

// Record where the app tries to go instead of really navigating.
const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }));
mockNuxtImport("navigateTo", () => navigateToMock);
mockNuxtImport("useRoute", () => () => ({ fullPath: "/admin/quiz" }));

const consentError = { data: { message: CONSENT_REQUIRED } };

beforeEach(() => {
  navigateToMock.mockClear();
  useUsersStore().setUserData(null);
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

describe("readApiError with consent", () => {
  it("returns the consent message and redirects", () => {
    useUsersStore().setUserData({ role: "admin-user" });
    const message = readApiError(consentError, "fallback");
    expect(message).toBe("Please accept the privacy policy to continue.");
    expect(navigateToMock).toHaveBeenCalledTimes(1);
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
