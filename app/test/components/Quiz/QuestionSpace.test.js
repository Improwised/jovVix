import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import QuestionSpace from "~/components/Quiz/QuestionSpace.vue";
import constants from "~/config/constants";

vi.mock("notivue", async (importOriginal) => ({
  ...(await importOriginal()),
  usePush: vi.fn(() => ({
    error: vi.fn(),
    warning: vi.fn(),
  })),
}));

const props = {
  data: {
    status: "success",
    data: {
      duration: 30,
      id: "1",
      no: 3,
      options: {
        1: "Scenic landscapes",
        2: "Cultural experiences",
        3: "Local cuisine",
        4: "Historical sites",
        5: "Adventure activities",
      },
      options_media: "text",
      question:
        "What features of a travel destination are most important to you when planning a vacation?",
      question_media: "text",
      question_time: "",
      quiz_id: "1",
      resource: "",
      totalJoinUser: 1,
      totalQuestions: 3,
    },
    event: "send_question",
    action: "send single question to user",
    component: "Question",
  },
};

const mountComponent = () => {
  return mount(QuestionSpace, {
    props,
    global: {
      stubs: {
        NuxtImg: true,
        NuxtLink: true,
        Popover: true,
        PopoverContent: true,
        PopoverTrigger: true,
        CodeBlockComponent: true,
      },
    },
  });
};

// @nuxt/test-utils starts the Nuxt app in a beforeAll hook, so mount
// there rather than at import time.
let wrapper;

beforeAll(() => {
  wrapper = mountComponent();
});

describe("QuestionSpace test", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("renders correctly when a question is present", () => {
    expect(wrapper.find("h3").exists()).toBe(true);
  });

  it("renders the question and options", () => {
    const options = wrapper.findAll("button");
    expect(options.length).toBe(6);
  });

  it("emits 'sendAnswer' when an answer is selected", async () => {
    const buttons = wrapper.findAll("button");
    const optionButton = buttons.find((b) =>
      b.text().includes("Scenic landscapes")
    );

    if (optionButton) {
      await optionButton.trigger("click");
      expect(wrapper.emitted("sendAnswer")).toBeTruthy();
    }
  });

  it("handles skipping the question", async () => {
    wrapper.vm.handleSkip({ preventDefault: vi.fn() });
    expect(wrapper.emitted("askSkip")).toBeTruthy();
  });

  it("renders the countdown if no question is present", async () => {
    props.data.event = constants.Counter;
    props.data.data.count = 3;

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("3");
  });

  it("renders admin skip button when not last question", async () => {
    props.isAdmin = true;
    props.data.event = "send_question";
    delete props.data.data.count;
    props.data.data.no = props.data.data.totalQuestions - 1;

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("Skip");
  });

  it("lets a participating host answer while retaining host controls", async () => {
    props.isAdmin = true;
    props.hostParticipates = true;
    props.data.event = "send_question";
    props.data.data.start_time = new Date().toISOString();

    wrapper.unmount();
    wrapper = mountComponent();

    const option = wrapper
      .findAll("button")
      .find((button) => button.text().includes("Scenic landscapes"));

    expect(option.attributes("disabled")).toBeUndefined();

    await option.trigger("click");

    expect(wrapper.emitted("sendAnswer")).toEqual([[[1]]]);
    expect(wrapper.text()).toContain("Skip");
  });

  it("restores a participating host's submitted answer", async () => {
    props.isAdmin = true;
    props.hostParticipates = true;
    props.restoredAnswer = 1;
    props.data.event = "send_question";

    wrapper.unmount();
    wrapper = mountComponent();

    const option = wrapper
      .findAll("button")
      .find((button) => button.text().includes("Scenic landscapes"));

    expect(option.attributes("disabled")).toBeDefined();
    expect(wrapper.text()).toContain("Answer locked");

    props.restoredAnswer = 0;
  });

  it("renders admin finish button when last question", async () => {
    props.isAdmin = true;
    props.data.event = "send_question";
    delete props.data.data.count;
    props.data.data.no = props.data.data.totalQuestions;

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("Finish Quiz");
  });

  // Accessibility tests

  it("renders an accessible screen reader announcement area", () => {
    const announcement = wrapper.find('[role="status"]');

    expect(announcement.exists()).toBe(true);
    expect(announcement.attributes("aria-live")).toBe("polite");
    expect(announcement.attributes("aria-atomic")).toBe("true");
  });

  it("announces the question number and text to screen readers", async () => {
    props.data.event = "send_question";
    props.data.data.no = 1;
    props.data.data.totalQuestions = 3;
    props.data.data.question = "What is accessibility?";

    wrapper.unmount();
    wrapper = mountComponent();

    await nextTick();

    const announcement = wrapper.find('[role="status"]');

    expect(announcement.text()).toContain("Question 1 of 3");
    expect(announcement.text()).toContain("What is accessibility?");
  });

  it("announces countdown updates to screen readers", async () => {
    vi.useFakeTimers();

    props.data.event = constants.Counter;
    props.data.data.count = 3;

    wrapper.unmount();
    wrapper = mountComponent();

    await nextTick();

    const announcement = wrapper.find('[role="status"]');

    // Initial countdown
    expect(announcement.text()).toBe("Get ready. 3");

    // Countdown: 2
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(announcement.text()).toBe("2");

    // Countdown: 1
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(announcement.text()).toBe("1");

    // Countdown finishes
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(announcement.text()).toBe("Go!");
  });
});

describe("QuestionSpace multiple answer question", () => {
  const multipleProps = (overrides = {}) => ({
    data: {
      status: "success",
      event: "send_question",
      data: {
        duration: 30,
        id: "2",
        no: 1,
        totalQuestions: 2,
        question: "Which of these are programming languages?",
        question_type_id: 3,
        options: { 1: "Go", 2: "HTML", 3: "Rust", 4: "CSS" },
        options_media: "text",
        question_media: "text",
        resource: "",
        start_time: new Date().toISOString(),
      },
    },
    ...overrides,
  });
  const mountMultiple = (overrides) =>
    mount(QuestionSpace, {
      props: multipleProps(overrides),
      attachTo: document.body,
      global: {
        stubs: {
          NuxtImg: true,
          Popover: true,
          PopoverContent: true,
          PopoverTrigger: true,
          CodeBlockComponent: true,
        },
      },
    });
  const option = (w, text) =>
    w.findAll("button").find((b) => b.text().includes(text));
  const submit = (w) =>
    w.findAll("button").find((b) => b.text().trim() === "Submit");
  const press = async (w, key) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    await w.vm.$nextTick();
  };

  let w;
  afterEach(() => w?.unmount());

  it("tells the player that more than one answer is correct", () => {
    w = mountMultiple();
    expect(w.text()).toContain(
      "More than one answer is correct. Select all that apply."
    );
  });

  it("shows the hint on the host screen too", () => {
    w = mountMultiple({ isAdmin: true });
    expect(w.text()).toContain("Select all that apply");
  });

  it("toggles options without sending, then submits the selected keys once", async () => {
    w = mountMultiple();
    await option(w, "Go").trigger("click");
    await option(w, "Rust").trigger("click");
    expect(w.emitted("sendAnswer")).toBeUndefined();
    expect(option(w, "Go").attributes("aria-pressed")).toBe("true");
    expect(option(w, "Rust").attributes("aria-pressed")).toBe("true");

    await option(w, "Rust").trigger("click");
    expect(option(w, "Rust").attributes("aria-pressed")).toBe("false");
    await option(w, "Rust").trigger("click");

    await submit(w).trigger("click");
    expect(w.emitted("sendAnswer")).toEqual([[[1, 3]]]);

    await option(w, "HTML").trigger("click");
    expect(w.emitted("sendAnswer")).toHaveLength(1);
    expect(w.text()).toContain("Answer locked");
  });

  it("keeps Submit disabled until an option is selected", async () => {
    w = mountMultiple();
    expect(submit(w).attributes("disabled")).toBeDefined();
    await option(w, "CSS").trigger("click");
    expect(submit(w).attributes("disabled")).toBeUndefined();
    await option(w, "CSS").trigger("click");
    expect(submit(w).attributes("disabled")).toBeDefined();
  });

  it("toggles options with number keys and submits with Enter", async () => {
    w = mountMultiple();
    await press(w, "2");
    await press(w, "4");
    expect(w.emitted("sendAnswer")).toBeUndefined();
    expect(option(w, "HTML").attributes("aria-pressed")).toBe("true");
    await press(w, "Enter");
    expect(w.emitted("sendAnswer")).toEqual([[[2, 4]]]);
  });

  it("restores every pick of a participating host, locked", () => {
    w = mountMultiple({
      isAdmin: true,
      hostParticipates: true,
      restoredAnswer: [1, 3],
    });
    for (const [text, pressed] of [
      ["Go", "true"],
      ["HTML", "false"],
      ["Rust", "true"],
      ["CSS", "false"],
    ]) {
      expect(option(w, text).attributes("aria-pressed")).toBe(pressed);
      expect(option(w, text).attributes("disabled")).toBeDefined();
    }
    expect(w.text()).toContain("Answer locked");
  });

  it("names the select and submit keys in the tip", () => {
    w = mountMultiple();
    expect(w.text()).toContain("to select, Enter to submit");
  });

  it("keeps one-tap answering for a single answer question", async () => {
    const single = multipleProps();
    single.data.data.question_type_id = 1;
    w = mount(QuestionSpace, {
      props: single,
      global: { stubs: { NuxtImg: true, CodeBlockComponent: true } },
    });
    await option(w, "Go").trigger("click");
    expect(w.emitted("sendAnswer")).toEqual([[[1]]]);
    expect(submit(w)).toBeUndefined();
    expect(w.text()).not.toContain("Select all that apply");
  });
});
