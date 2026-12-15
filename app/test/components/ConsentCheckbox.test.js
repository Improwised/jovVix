import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ConsentCheckbox from "~/components/common/ConsentCheckbox.vue";

const enabledConfig = {
  enabled: true,
  terms_url: "https://example.com/terms",
  privacy_url: "https://example.com/privacy",
};

const mountComponent = (props = {}) => mount(ConsentCheckbox, { props });

describe("ConsentCheckbox test", () => {
  it("renders nothing when the flow is disabled", () => {
    const wrapper = mountComponent({ config: { enabled: false } });
    expect(wrapper.find("input[type='checkbox']").exists()).toBe(false);
  });

  it("renders an unticked checkbox when the flow is enabled", () => {
    const wrapper = mountComponent({ config: enabledConfig });
    const checkbox = wrapper.find("input[type='checkbox']");
    expect(checkbox.exists()).toBe(true);
    expect(checkbox.element.checked).toBe(false);
  });

  it("links to the terms and privacy URLs in a new tab", () => {
    const wrapper = mountComponent({ config: enabledConfig });
    const links = wrapper.findAll("a");
    expect(links.map((link) => link.attributes("href"))).toEqual([
      enabledConfig.terms_url,
      enabledConfig.privacy_url,
    ]);
    links.forEach((link) => {
      expect(link.attributes("target")).toBe("_blank");
    });
  });

  it("emits the ticked state for v-model", async () => {
    const wrapper = mountComponent({ config: enabledConfig });
    await wrapper.find("input[type='checkbox']").setValue(true);
    expect(wrapper.emitted("update:modelValue")[0]).toEqual([true]);
  });
});
