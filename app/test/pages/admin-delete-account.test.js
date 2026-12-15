import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import { useRuntimeConfig } from "#imports";
import AdminProfile from "~/pages/admin/index.vue";

// The page calls useFetch without await; hand it empty refs so it renders without network access.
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

// What DELETE /kratos/user answers next.
let deleteResponse;

let page;
const Parent = defineComponent({
  render: () => h(Suspense, null, { default: () => h(AdminProfile) }),
});

beforeAll(async () => {
  // The page asks with the app's ConfirmModal, never the browser's confirm().
  vi.stubGlobal("confirm", () => {
    throw new Error("browser confirm() must not be used");
  });
  registerEndpoint(useRuntimeConfig().public.apiUrl + "/kratos/user", {
    method: "DELETE",
    handler: () => deleteResponse(),
  });
  const wrapper = mount(Parent, {
    global: {
      stubs: {
        ClientOnly: { template: "<div><slot /></div>" },
        NuxtImg: true,
        NuxtLink: true,
        QuizListCard: true,
        Pagination: true,
        UtilsQuizListWaiting: true,
      },
    },
  });
  await flushPromises();
  page = wrapper.findComponent(AdminProfile);
});

beforeEach(() => {
  toast.error.mockReset();
});

const jsonError = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("Admin profile: delete account", () => {
  it("asks first with the app's pop-up and deletes nothing on Cancel", async () => {
    const deleted = vi.fn(() => ({ status: "success" }));
    deleteResponse = deleted;
    page.vm.deleteConfirmOpen = true;
    await flushPromises();
    expect(document.body.textContent).toContain("Delete your account?");
    await page.vm.confirmDeleteAccount(false);
    expect(page.vm.deleteConfirmOpen).toBe(false);
    expect(deleted).not.toHaveBeenCalled();
  });

  it("deletes after the user confirms", async () => {
    const deleted = vi.fn(() => ({ status: "success" }));
    deleteResponse = deleted;
    page.vm.deleteConfirmOpen = true;
    await page.vm.confirmDeleteAccount(true);
    expect(deleted).toHaveBeenCalledOnce();
  });

  it("shows the API's error message when deletion fails", async () => {
    // The API's JSONError body (jsend).
    deleteResponse = () =>
      jsonError(500, {
        status: "error",
        code: 500,
        message: "error while deleting user, please try after sometime",
      });
    await page.vm.deleteAccount();
    expect(toast.error).toHaveBeenCalledWith(
      "error while deleting user, please try after sometime"
    );
  });

  it("falls back to a generic message when the API sends none", async () => {
    deleteResponse = () => jsonError(502, {});
    await page.vm.deleteAccount();
    expect(toast.error).toHaveBeenCalledWith("Failed to delete the user.");
  });
});
