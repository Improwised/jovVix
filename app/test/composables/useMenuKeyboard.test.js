import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { useMenuKeyboard } from "../../composables/useMenuKeyboard";

const Menu = defineComponent({
  setup() {
    const root = ref(null);
    const open = ref(false);
    const keys = useMenuKeyboard(root, open);
    return () =>
      h(
        "div",
        { ref: root, onKeydown: keys.onKeydown, onFocusout: keys.onFocusout },
        [
          h(
            "button",
            {
              id: "trigger",
              "aria-expanded": String(open.value),
              onClick: () => (open.value = !open.value),
            },
            "Filter"
          ),
          open.value
            ? h("div", { role: "listbox" }, [
                h(
                  "button",
                  {
                    id: "a",
                    role: "option",
                    onClick: () => (open.value = false),
                  },
                  "A"
                ),
                h("button", { id: "b", role: "option" }, "B"),
              ])
            : null,
        ]
      );
  },
});

const press = async (key) => {
  document.activeElement.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
  );
  await nextTick();
  await nextTick();
};

describe("useMenuKeyboard", () => {
  it("Escape closes the menu and returns focus to the trigger", async () => {
    const wrapper = mount(Menu, { attachTo: document.body });
    document.getElementById("trigger").click();
    await nextTick();
    document.getElementById("b").focus();

    await press("Escape");
    expect(document.getElementById("b")).toBeNull();
    expect(document.activeElement?.id).toBe("trigger");

    wrapper.unmount();
  });

  it("closes when focus tabs out of the menu", async () => {
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    const wrapper = mount(Menu, { attachTo: document.body });
    document.getElementById("trigger").click();
    await nextTick();
    document.getElementById("a").focus();

    outside.focus();
    await nextTick();
    expect(document.getElementById("a")).toBeNull();

    wrapper.unmount();
    outside.remove();
  });

  it("keeps focus on the trigger when choosing an item closes the menu", async () => {
    const wrapper = mount(Menu, { attachTo: document.body });
    document.getElementById("trigger").click();
    await nextTick();
    document.getElementById("a").focus();

    document.getElementById("a").click();
    await nextTick();
    expect(document.getElementById("a")).toBeNull();
    expect(document.activeElement?.id).toBe("trigger");

    wrapper.unmount();
  });
});
