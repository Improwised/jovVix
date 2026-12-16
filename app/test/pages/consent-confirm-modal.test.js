import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import {
  afterAll,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  vi,
} from "vitest";
import { defineComponent, h, Suspense } from "vue";
import { useRuntimeConfig } from "#imports";
import AdminProfile from "~/pages/admin/index.vue";
import ConsentPage from "~/pages/consent.vue";
import { useUsersStore } from "~~/store/users";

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
    // An API that does not send the waiting time also deletes nothing.
    expect(document.body.textContent).not.toContain("will be deleted");
    expect(withdrawMock).not.toHaveBeenCalled();
    await page.vm.confirmWithdrawConsent(false);
  });

  it("says the account will be deleted after the waiting time", async () => {
    consentStatus.withdrawal_grace_days = 30;
    const page = await mountPage(AdminProfile);
    page.vm.handleWithdrawConsent();
    await flushPromises();
    expect(document.body.textContent).toContain(
      "If you do not agree again within 30 days, your account and its data will be deleted."
    );
    await page.vm.confirmWithdrawConsent(false);
    delete consentStatus.withdrawal_grace_days;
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

describe("Consent page: after a withdrawal", () => {
  const daysFromNow = (days) =>
    new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const withdrawnAt = daysFromNow(-10);
  const deleteOn = daysFromNow(20);
  const shown = (date) => new Date(date).toLocaleDateString();

  beforeEach(() => {
    consentStatus.accepted = false;
    consentStatus.withdrawn_at = withdrawnAt;
  });
  afterAll(() => {
    delete consentStatus.withdrawn_at;
    delete consentStatus.delete_on;
  });

  it("shows the date until which the user can keep the account", async () => {
    consentStatus.delete_on = deleteOn;
    const page = await mountPage(ConsentPage);
    expect(page.text()).toContain(
      `You withdrew consent on ${shown(withdrawnAt)}.`
    );
    expect(page.text()).toContain(
      `Agree again before ${shown(deleteOn)} to keep your account.`
    );
  });

  it("does not name a date that has already passed", async () => {
    consentStatus.delete_on = daysFromNow(-1);
    const page = await mountPage(ConsentPage);
    expect(page.text()).toContain("Agree now to keep your account.");
    expect(page.text()).not.toContain("Agree again before");
  });

  it("promises no deletion when the API sends no date", async () => {
    consentStatus.delete_on = null;
    const page = await mountPage(ConsentPage);
    expect(page.text()).toContain(
      "Agree to continue, or delete your account now."
    );
    expect(page.text()).not.toContain("will be deleted");
  });
});

describe("Consent page: agreeing fails", () => {
  let replyStatus;
  beforeAll(() => {
    consentStatus.accepted = false;
    registerEndpoint(useRuntimeConfig().public.apiUrl + "/consents", {
      method: "POST",
      handler: (event) => {
        event.node.res.statusCode = replyStatus;
        return { status: "error" };
      },
    });
  });
  beforeEach(() => {
    toast.error.mockClear();
    useUsersStore().setUserData({ role: "admin-user" });
  });

  const agree = async () => {
    const page = await mountPage(ConsentPage);
    page.vm.ticked = true;
    await page.vm.agree();
    await flushPromises();
    return page;
  };

  it("says the account is gone and offers no retry", async () => {
    replyStatus = 404;
    const page = await agree();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Your account has already been deleted."
    );
    expect(page.vm.saveFailed).toBe(false);
    expect(useUsersStore().getUserData()).toBeNull();
  });

  it("offers to try again for any other error", async () => {
    replyStatus = 500;
    const page = await agree();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Could not save your consent. Please try again."
    );
    expect(page.text()).toContain("Try again");
    expect(useUsersStore().getUserData()).not.toBeNull();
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
