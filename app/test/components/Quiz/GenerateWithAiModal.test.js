import { useRuntimeConfig } from "#imports";
import { registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import GenerateWithAiModal from "~/components/Quiz/GenerateWithAiModal.vue";

vi.mock("notivue", () => ({
  usePush: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
}));

const generated = {
  suggested_title: "Rivers",
  questions: [
    {
      question: "Longest river?",
      options: ["Nile", "Ganga"],
      correct_answer: 1,
    },
  ],
};

// The dialogs teleport to <body>, so look there.
const dialog = (title) =>
  [...document.querySelectorAll('[role="dialog"]')].find(
    (el) => el.querySelector("h2")?.textContent.trim() === title
  );
const press = async (root, label) => {
  [...root.querySelectorAll("button")]
    .find((el) => el.textContent.trim() === label)
    .click();
  await flushPromises();
};
const pressClose = async (root) => {
  root.querySelector("[data-dialog-close]").click();
  await flushPromises();
};

const DISCARD = "Discard these questions?";
let wrapper;
let nativeConfirm;
let opener;

const openWith = async (results) => {
  opener = document.body.appendChild(document.createElement("button"));
  opener.focus();
  wrapper = mount(GenerateWithAiModal, {
    props: {
      modelValue: false,
      "onUpdate:modelValue": (modelValue) => wrapper.setProps({ modelValue }),
    },
    attachTo: document.body,
    global: { stubs: { transition: true } },
  });
  await wrapper.setProps({ modelValue: true });
  await flushPromises();
  await vi.waitFor(() => expect(dialog("Connect an AI provider")).toBeTruthy());
  wrapper.vm.view = "generate";
  wrapper.vm.generated = results;
  await flushPromises();
  return dialog("Generate a quiz with AI");
};

describe("closing the AI window with unsaved questions", () => {
  beforeAll(() => {
    const { apiUrl } = useRuntimeConfig().public;
    registerEndpoint(`${apiUrl}/ai/status`, () => ({ data: {} }));
    registerEndpoint(`${apiUrl}/ai/settings`, () => ({ data: {} }));
  });
  beforeEach(() => {
    nativeConfirm = vi.fn(() => false);
    vi.stubGlobal("confirm", nativeConfirm);
  });
  afterEach(() => {
    wrapper.unmount();
    opener.remove();
    vi.unstubAllGlobals();
  });

  it("asks in the app's dialog, and Cancel keeps the questions", async () => {
    await pressClose(await openWith(generated));
    expect(dialog(DISCARD)).toBeTruthy();
    expect(nativeConfirm).not.toHaveBeenCalled();

    await press(dialog(DISCARD), "Cancel");
    expect(dialog(DISCARD)).toBeUndefined();
    expect(dialog("Generate a quiz with AI").textContent).toContain(
      "Longest river?"
    );
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    // The AI window is still open, so the page behind it must stay locked.
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("closes once when the user discards", async () => {
    await pressClose(await openWith(generated));
    await press(dialog(DISCARD), "Discard");
    expect(dialog(DISCARD)).toBeUndefined();
    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
    // The page scrolls again and has the focus back.
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(opener);
  });

  it("Escape in the question closes only the question", async () => {
    await pressClose(await openWith(generated));
    expect(dialog(DISCARD)).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(dialog(DISCARD)).toBeUndefined();
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  });

  it("closes without asking when there is nothing to lose", async () => {
    await pressClose(await openWith(null));
    expect(dialog(DISCARD)).toBeUndefined();
    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
  });
});
