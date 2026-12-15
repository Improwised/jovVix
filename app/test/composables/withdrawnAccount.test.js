import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectIfAccountWillBeDeleted } from "../../composables/withdrawnAccount";

const { navigateToMock, mocks } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
  mocks: {
    config: { enabled: true },
    agreed: false,
    status: async () => ({}),
    statusCalls: 0,
  },
}));
mockNuxtImport("navigateTo", () => navigateToMock);

vi.mock("@/composables/consent", async (importOriginal) => ({
  ...(await importOriginal()),
  loadConsentConfig: async () => mocks.config,
  isConsentAccepted: () => mocks.agreed,
  getConsentStatus: () => {
    mocks.statusCalls += 1;
    return mocks.status();
  },
}));

const withdrew = { accepted: false, delete_on: "2026-01-31T10:00:00Z" };

beforeEach(async () => {
  await useRouter().push("/");
  mocks.config = { enabled: true };
  mocks.agreed = false;
  mocks.status = async () => withdrew;
  mocks.statusCalls = 0;
  navigateToMock.mockClear();
});

describe("redirectIfAccountWillBeDeleted", () => {
  it("takes a user who withdrew to the consent page", async () => {
    await redirectIfAccountWillBeDeleted();
    expect(navigateToMock).toHaveBeenCalledWith(
      { path: "/consent", query: { next: "/" } },
      { external: true }
    );
  });

  it.each([
    ["has agreed", async () => ({ accepted: true, delete_on: null })],
    ["has not agreed yet", async () => ({ accepted: false, delete_on: null })],
    [
      "is not signed in",
      async () => {
        throw new Error("401");
      },
    ],
  ])("leaves a user who %s on the home page", async (_, status) => {
    mocks.status = status;
    await redirectIfAccountWillBeDeleted();
    expect(mocks.statusCalls).toBe(1);
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("does not pull the user back from a page opened meanwhile", async () => {
    mocks.status = async () => {
      await useRouter().push("/join");
      return withdrew;
    };
    await redirectIfAccountWillBeDeleted();
    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("asks nothing when the flow is off", async () => {
    mocks.config = { enabled: false };
    await redirectIfAccountWillBeDeleted();
    expect(mocks.statusCalls).toBe(0);
    expect(navigateToMock).not.toHaveBeenCalled();
  });
});
