import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import { useRuntimeConfig } from "#imports";
import CategoriesPage from "~/pages/admin/categories/index.vue";

const category = {
  id: "c1",
  name: "Science",
  quiz_count: 3,
  created_at: "2026-01-01T00:00:00Z",
};

// The page calls useFetch without await; hand it one category so a row renders.
const vue = await vi.hoisted(() => import("vue"));
mockNuxtImport("useFetch", () => () => ({
  data: vue.ref({ data: [category] }),
  error: vue.ref(null),
  pending: vue.ref(false),
  refresh: () => {},
}));
// Keep the admin guard from redirecting the page away mid-test.
mockNuxtImport("navigateTo", () => () => {});
mockNuxtImport("setUserDataStore", () => async () => {});

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("notivue", () => ({ usePush: () => toast }));

const deleteHandler = vi.fn(() => ({ status: "success" }));

let wrapper;
let page;
const Parent = defineComponent({
  render: () => h(Suspense, null, { default: () => h(CategoriesPage) }),
});

beforeAll(async () => {
  registerEndpoint(useRuntimeConfig().public.apiUrl + "/categories/c1", {
    method: "DELETE",
    handler: () => deleteHandler(),
  });
  wrapper = mount(Parent, {
    global: {
      stubs: { NuxtLink: true, NuxtImg: true },
    },
  });
  await flushPromises();
  page = wrapper.findComponent(CategoriesPage);
});

beforeEach(() => {
  deleteHandler.mockClear();
  toast.success.mockReset();
  page.vm.deleteModalOpen = false;
});

const clickTrash = async () => {
  await page.find('button[aria-label="Delete category"]').trigger("click");
  await flushPromises();
};

describe("Categories: delete confirmation", () => {
  it("asks before deleting instead of calling the API", async () => {
    await clickTrash();
    expect(page.vm.deleteModalOpen).toBe(true);
    expect(page.vm.deleteCategoryMessage).toContain('"Science"');
    expect(deleteHandler).not.toHaveBeenCalled();
  });

  it("keeps the category when the dialog is dismissed", async () => {
    await clickTrash();
    page.vm.deleteModalOpen = false;
    await flushPromises();
    expect(deleteHandler).not.toHaveBeenCalled();
  });

  it("deletes the category once confirmed", async () => {
    await clickTrash();
    await page.vm.confirmDeleteCategory();
    await flushPromises();
    expect(deleteHandler).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      "Category deleted successfully."
    );
  });
});
