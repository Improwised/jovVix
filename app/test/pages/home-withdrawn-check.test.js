import { mountSuspended } from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "../../pages/index.vue";
import { useUsersStore } from "../../store/users";

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }));

vi.mock("@/composables/withdrawnAccount", () => ({
  redirectIfAccountWillBeDeleted: redirectMock,
}));

let wrapper;

const mountHome = async () => {
  wrapper = await mountSuspended(HomePage, { shallow: true });
  await flushPromises();
};

beforeEach(() => {
  useUsersStore().setUserData(null);
  redirectMock.mockClear();
});

afterEach(() => wrapper?.unmount());

describe("home page: check for an account that will be deleted", () => {
  it("asks nothing for a signed-out visitor", async () => {
    await mountHome();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("asks nothing for a guest", async () => {
    useUsersStore().setUserData({ role: "guest-user" });
    await mountHome();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("asks for a registered user", async () => {
    useUsersStore().setUserData({ role: "admin-user" });
    await mountHome();
    expect(redirectMock).toHaveBeenCalledTimes(1);
  });

  it("asks when the user is known only after the page opened", async () => {
    await mountHome();
    useUsersStore().setUserData({ role: "admin-user" });
    await flushPromises();
    expect(redirectMock).toHaveBeenCalledTimes(1);
  });
});
