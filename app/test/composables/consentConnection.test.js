import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectIfConsentMissing } from "../../composables/consentConnection";

// When a live-quiz connection drops, the page asks this helper before showing
// a connection error. It must only redirect when the API says the user has
// not agreed, and otherwise leave the page exactly as before.

const mocks = vi.hoisted(() => ({
  config: { enabled: true },
  status: { accepted: false },
  statusFails: false,
  statusCalls: 0,
  redirect: vi.fn(),
}));

vi.mock("@/composables/consent", () => ({
  loadConsentConfig: async () => mocks.config,
  getConsentStatus: async () => {
    mocks.statusCalls += 1;
    if (mocks.statusFails) throw new Error("network");
    return mocks.status;
  },
}));

vi.mock("@/composables/apiError", () => ({
  handleConsentRequired: mocks.redirect,
}));

beforeEach(() => {
  mocks.config = { enabled: true };
  mocks.status = { accepted: false };
  mocks.statusFails = false;
  mocks.statusCalls = 0;
  mocks.redirect.mockClear();
});

describe("redirectIfConsentMissing", () => {
  it("sends the user to agree when consent is missing", async () => {
    expect(await redirectIfConsentMissing()).toBe(true);
    expect(mocks.redirect).toHaveBeenCalledOnce();
  });

  it("does nothing when the user has agreed (a real connection problem)", async () => {
    mocks.status = { accepted: true };
    expect(await redirectIfConsentMissing()).toBe(false);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("asks nothing and changes nothing when the flow is off", async () => {
    mocks.config = { enabled: false };
    expect(await redirectIfConsentMissing()).toBe(false);
    expect(mocks.statusCalls).toBe(0);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("shows the usual connection error when the check itself fails", async () => {
    mocks.statusFails = true;
    expect(await redirectIfConsentMissing()).toBe(false);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
