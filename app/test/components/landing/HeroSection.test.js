import { mount } from "@vue/test-utils";
import { describe, it, expect, beforeAll } from "vitest";
import HeroSection from "~/components/landing/HeroSection.vue";

describe("landing hero", () => {
  // Mount in a hook: the describe body runs before the Nuxt test app exists,
  // and NuxtLink then throws NUXT_E1001.
  let wrapper;
  beforeAll(() => {
    wrapper = mount(HeroSection, {
      global: {
        stubs: {
          NuxtImg: true,
          NuxtLink: { props: ["to"], template: '<a :href="to"><slot /></a>' },
        },
      },
    });
  });

  it("names gatherings in the headline", () => {
    expect(wrapper.find("h1").text()).toMatch(/meetup|party|family/i);
  });

  it("leads to the ready-made quizzes with one button", () => {
    const link = wrapper
      .findAll("a")
      .find((a) => a.text().includes("Host a quiz now"));
    expect(link).toBeTruthy();
    expect(link.attributes("href")).toBe("/quizzes");
  });
});
