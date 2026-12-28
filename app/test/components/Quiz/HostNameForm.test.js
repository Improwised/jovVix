import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import HostNameForm from "@/components/Quiz/HostNameForm.vue";

const mountForm = (props = {}) =>
  mount(HostNameForm, {
    props: {
      modelValue: "Quiz Master",
      error: "This name is already taken.",
      suggestions: ["QuizMaster2", "MasterQuiz"],
      ...props,
    },
  });

describe("HostNameForm", () => {
  it("shows the room's message and the name being typed", () => {
    const wrapper = mountForm();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "This name is already taken."
    );
    expect(wrapper.get("input").element.value).toBe("Quiz Master");
  });

  it("offers each suggestion as the new name", async () => {
    const wrapper = mountForm();
    const suggestion = wrapper
      .findAll("button")
      .find((button) => button.text() === "QuizMaster2");
    await suggestion.trigger("click");
    expect(wrapper.emitted("update:modelValue")).toEqual([["QuizMaster2"]]);
  });

  it("retries with the typed name, on the button and on Enter", async () => {
    const wrapper = mountForm();
    const retry = wrapper
      .findAll("button")
      .find((button) => button.text() === "Play with this name");
    await retry.trigger("click");
    await wrapper.get("input").trigger("keydown.enter");
    expect(wrapper.emitted("retry")).toEqual([
      ["Quiz Master"],
      ["Quiz Master"],
    ]);
  });

  it("does not retry an empty name, or while the room is answering", async () => {
    const empty = mountForm({ modelValue: "   " });
    await empty.get("input").trigger("keydown.enter");
    expect(empty.emitted("retry")).toBeUndefined();

    const pending = mountForm({ pending: true });
    await pending.get("input").trigger("keydown.enter");
    expect(pending.emitted("retry")).toBeUndefined();
  });

  it("can be cancelled", async () => {
    const wrapper = mountForm();
    const cancel = wrapper
      .findAll("button")
      .find((button) => button.text() === "Cancel");
    await cancel.trigger("click");
    expect(wrapper.emitted("cancel")).toHaveLength(1);
  });
});
