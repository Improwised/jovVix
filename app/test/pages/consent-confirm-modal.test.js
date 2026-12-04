import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import { useRuntimeConfig } from "#imports";
import AdminProfile from "~/pages/admin/index.vue";
import ConsentPage from "~/pages/consent.vue";

// Withdraw Consent (profile) and Delete my account (consent page) ask with the
// app's own ConfirmModal, not the browser's confirm(). The action runs only
// after the user confirms.

const vue = await vi.hoisted(() => import("vue"));
mockNuxtImport("useFetch", () => () => ({
  data: vue.ref(null),
  error: vue.ref(null),
  status: vue.ref("success"),
  pending: vue.ref(false),
  refresh: () => {},
}));

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("notivue", () => ({ usePush: () => toast }));

const { withdrawMock, logoutMock, consentStatus } = vi.hoisted(() => ({
  withdrawMock: vi.fn(async () => ({})),
  logoutMock: vi.fn(async () => {}),
  // The profile shows Withdraw only after agreeing; the consent page shows
  // Delete only before agreeing.
  consentStatus: { accepted: true },
}));
vi.mock("@/composables/consent", async (importOriginal) => ({
  ...(await importOriginal()),
  loadConsentConfig: vi.fn(async () => ({ enabled: true, loaded: true })),
  getConsentStatus: vi.fn(async () => ({ ...consentStatus })),
  withdrawConsent: withdrawMock,
}));
vi.mock("@/composables/auth", async (importOriginal) => ({
  ...(await importOriginal()),
  handleLogout: logoutMock,
}));

const deleteCalls = vi.fn(() => ({ status: "success" }));

const stubs = {
  ClientOnly: { template: "<div><slot /></div>" },
  NuxtImg: true,
  NuxtLink: true,
  QuizListCard: true,
  Pagination: true,
  UtilsQuizListWaiting: true,
};

const mountPage = async (Page) => {
  const Parent = defineComponent({
    render: () => h(Suspense, null, { default: () => h(Page) }),
  });
  const wrapper = mount(Parent, { global: { stubs } });
  await flushPromises();
  return wrapper.findComponent(Page);
};

beforeAll(() => {
  // Any call to the browser's dialog fails the test.
  vi.stubGlobal(
    "confirm",
    vi.fn(() => {
      throw new Error("browser confirm() must not be used");
    })
  );
  registerEndpoint(useRuntimeConfig().public.apiUrl + "/kratos/user", {
    method: "DELETE",
    handler: deleteCalls,
  });
});

beforeEach(() => {
  withdrawMock.mockClear();
  logoutMock.mockClear();
  deleteCalls.mockClear();
});

describe("Profile: Withdraw Consent", () => {
  it("opens the app's confirm pop-up and withdraws nothing yet", async () => {
    const page = await mountPage(AdminProfile);
    page.vm.handleWithdrawConsent();
    expect(page.vm.withdrawConfirmOpen).toBe(true);
    await flushPromises();
    // ConfirmModal teleports to <body>.
    expect(document.body.textContent).toContain("Withdraw your consent?");
    expect(withdrawMock).not.toHaveBeenCalled();
    await page.vm.confirmWithdrawConsent(false);
  });

  it("does nothing when the user cancels", async () => {
    const page = await mountPage(AdminProfile);
    page.vm.handleWithdrawConsent();
    await page.vm.confirmWithdrawConsent(false);
    expect(page.vm.withdrawConfirmOpen).toBe(false);
    expect(withdrawMock).not.toHaveBeenCalled();
    expect(logoutMock).not.toHaveBeenCalled();
  });

  it("withdraws and signs out when the user confirms", async () => {
    const page = await mountPage(AdminProfile);
    page.vm.handleWithdrawConsent();
    await page.vm.confirmWithdrawConsent(true);
    expect(withdrawMock).toHaveBeenCalledOnce();
    expect(logoutMock).toHaveBeenCalledOnce();
  });
});

describe("Consent page: Delete my account", () => {
  beforeAll(() => {
    consentStatus.accepted = false;
  });

  it("deletes nothing when the user cancels", async () => {
    const page = await mountPage(ConsentPage);
    page.vm.deleteConfirmOpen = true;
    await flushPromises();
    expect(document.body.textContent).toContain("Delete your account?");
    await page.vm.confirmDeleteAccount(false);
    expect(page.vm.deleteConfirmOpen).toBe(false);
    expect(deleteCalls).not.toHaveBeenCalled();
  });

  it("deletes the account when the user confirms", async () => {
    const page = await mountPage(ConsentPage);
    page.vm.deleteConfirmOpen = true;
    await page.vm.confirmDeleteAccount(true);
    expect(deleteCalls).toHaveBeenCalledOnce();
  });
});
