import { mount } from "@vue/test-utils";
import { describe, it, expect, vi } from "vitest";
import { defineComponent } from "vue";
import NavigationLink from "~/components/common/NavigationLink.vue";

const FormHost = defineComponent({
  components: { NavigationLink },
  props: {
    buttonAttrs: { type: Object, default: () => ({}) },
    onSubmit: { type: Function, required: true },
  },
  template:
    '<form @submit.prevent="onSubmit"><NavigationLink v-bind="buttonAttrs" url-name="Action" /></form>',
});

describe("NavigationLink", () => {
  it("defaults button elements to type='button' so they do not submit forms", async () => {
    const onSubmit = vi.fn();
    const wrapper = mount(FormHost, {
      props: { onSubmit },
      attachTo: document.body,
    });
    try {
      const button = wrapper.find("button");
      expect(button.exists()).toBe(true);
      expect(button.attributes("type")).toBe("button");

      button.element.click();
      await wrapper.vm.$nextTick();
      expect(onSubmit).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });

  it("respects an explicit type='submit' inside forms", async () => {
    const onSubmit = vi.fn();
    const wrapper = mount(FormHost, {
      props: { buttonAttrs: { type: "submit" }, onSubmit },
      attachTo: document.body,
    });
    try {
      const button = wrapper.find("button");
      expect(button.attributes("type")).toBe("submit");

      button.element.click();
      await wrapper.vm.$nextTick();
      expect(onSubmit).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  it("renders a link without a button type attribute when url is provided", () => {
    const wrapper = mount(NavigationLink, {
      props: { url: "/quizzes", urlName: "Browse" },
      global: {
        stubs: {
          NuxtLink: {
            props: ["to"],
            template: '<a :href="to"><slot /></a>',
          },
        },
      },
    });

    const link = wrapper.find("a");
    expect(link.exists()).toBe(true);
    expect(link.attributes("href")).toBe("/quizzes");
    expect(link.attributes("type")).toBeUndefined();
  });
});
