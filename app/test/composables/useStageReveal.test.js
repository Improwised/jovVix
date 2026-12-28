import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { useStageReveal } from "@/composables/useStage";

// A stand-in that is as strict as the browser: observing anything but an element throws.
let observed = [];
class StrictObserver {
  observe(el) {
    if (!(el instanceof Element)) {
      throw new TypeError("parameter 1 is not of type 'Element'.");
    }
    observed.push(el);
  }
  disconnect() {
    observed = [];
  }
}

const Host = defineComponent({
  props: { filled: { type: Boolean, default: false } },
  setup(props) {
    const grid = ref(null);
    const { anim } = useStageReveal(grid);
    return () =>
      h("div", [
        props.filled
          ? h("div", { ref: grid, class: "grid", "data-anim": anim.value })
          : h("p", "No trending quizzes yet."),
      ]);
  },
});

describe("useStageReveal", () => {
  beforeEach(() => {
    observed = [];
    vi.stubGlobal("IntersectionObserver", StrictObserver);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("does not fail when its element is not on the page", async () => {
    const wrapper = mount(Host);
    await nextTick();
    expect(observed).toHaveLength(0);
    expect(wrapper.text()).toContain("No trending quizzes yet.");
  });

  it("starts watching the element when it arrives later", async () => {
    const wrapper = mount(Host);
    await wrapper.setProps({ filled: true });
    await nextTick();
    expect(observed).toHaveLength(1);
    expect(wrapper.find(".grid").attributes("data-anim")).toBe("true");
  });
});
