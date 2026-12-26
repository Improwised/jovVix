import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { useDialogFocus } from "../../composables/useDialogFocus";

const open = ref(false);

// `mounted` mimics a dialog rendered with v-if in its parent: it passes a plain
// `true` and only exists while open.
const Dialog = defineComponent({
  props: { mounted: Boolean },
  setup(props) {
    const panel = ref(null);
    useDialogFocus(panel, props.mounted ? true : open);
    return () =>
      props.mounted || open.value
        ? h("div", { ref: panel, role: "dialog" }, [
            h("button", { "data-dialog-close": "" }, "Close"),
            h("button", { id: "first" }, "First"),
            h("button", { id: "last" }, "Last"),
          ])
        : h("span");
  },
});

const tab = (shiftKey = false) =>
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", shiftKey, cancelable: true })
  );

const flush = async () => {
  await nextTick();
  await nextTick();
};

const focusedOpener = () => {
  const opener = document.createElement("button");
  document.body.appendChild(opener);
  opener.focus();
  return opener;
};

describe("useDialogFocus", () => {
  it("moves focus in past the close button, wraps Tab, and returns focus on close", async () => {
    open.value = false;
    const opener = focusedOpener();
    const wrapper = mount(Dialog, { attachTo: document.body });

    open.value = true;
    await flush();
    expect(document.activeElement?.id).toBe("first");

    document.getElementById("last").focus();
    tab();
    expect(document.activeElement?.textContent).toBe("Close");

    tab(true);
    expect(document.activeElement?.id).toBe("last");

    open.value = false;
    await flush();
    expect(document.activeElement).toBe(opener);

    wrapper.unmount();
    opener.remove();
  });

  it("leaves Tab to the dialog on top when two are open", async () => {
    const mountOpen = () =>
      mount(Dialog, { props: { mounted: true }, attachTo: document.body });
    const below = mountOpen();
    await flush();
    const top = mountOpen();
    await flush();
    const first = top.find("#first").element;
    expect(document.activeElement).toBe(first);

    // Tab between two buttons is the browser's job: neither dialog moves focus.
    tab();
    expect(document.activeElement).toBe(first);

    top.unmount();
    below.find("#last").element.focus();
    tab();
    expect(document.activeElement).toBe(below.find("button").element);
    below.unmount();
  });

  it("returns focus when a v-if dialog unmounts", async () => {
    const opener = focusedOpener();
    const wrapper = mount(Dialog, {
      props: { mounted: true },
      attachTo: document.body,
    });
    await flush();
    expect(document.activeElement?.id).toBe("first");

    wrapper.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
