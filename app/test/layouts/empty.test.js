import { afterEach, describe, expect, it } from "vitest";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import EmptyLayout from "~/layouts/empty.vue";

const mountLayout = async (meta) => {
  Object.assign(useRoute().meta, { hideSidebar: true, ...meta });
  return mountSuspended(EmptyLayout, {
    route: false,
    slots: { default: () => "Page content" },
    global: { stubs: { AppFooter: { template: "<footer />" } } },
  });
};

afterEach(() => {
  delete useRoute().meta.hideSidebar;
  delete useRoute().meta.hideFooter;
});

describe("empty layout footer", () => {
  it("shows the footer by default", async () => {
    const wrapper = await mountLayout({});
    expect(wrapper.text()).toContain("Page content");
    expect(wrapper.find("footer").exists()).toBe(true);
  });

  it("hides the footer when the page sets hideFooter", async () => {
    const wrapper = await mountLayout({ hideFooter: true });
    expect(wrapper.text()).toContain("Page content");
    expect(wrapper.find("footer").exists()).toBe(false);
  });

  it.each(["admin-arrange-session_id", "join-play-code"])(
    "the %s quiz page sets hideFooter",
    (name) => {
      const page = useRouter()
        .getRoutes()
        .find((route) => route.name === name);
      expect(page?.meta.hideFooter).toBe(true);
    }
  );
});
