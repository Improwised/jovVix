import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import PlayedQuiz from "~/pages/admin/played_quiz/[played_quiz_id].vue";

const vue = await vi.hoisted(() => import("vue"));
const state = vi.hoisted(() => ({ data: null, error: null, pending: false }));
const asked = vi.hoisted(() => vi.fn());
mockNuxtImport("useFetch", () => (url) => {
  asked(url);
  return {
    data: vue.ref(state.data),
    error: vue.ref(state.error),
    pending: vue.ref(state.pending),
  };
});
mockNuxtImport("useRoute", () => () => ({
  params: { played_quiz_id: "played-1" },
  query: {},
}));

const row = (question, answer, score) => ({
  question,
  question_type: "single answer",
  question_type_id: 1,
  options: { 1: "Paris", 2: "Lyon" },
  correct_answer: "[1]",
  selected_answer: { String: answer ? `[${answer}]` : "" },
  is_attend: Boolean(answer),
  calculated_score: score,
  response_time: answer ? 2000 : -1,
});

const open = async (next) => {
  Object.assign(state, { data: null, error: null, pending: false }, next);
  const wrapper = mount(
    defineComponent({
      render: () => h(Suspense, null, { default: () => h(PlayedQuiz) }),
    }),
    { global: { stubs: { NuxtLink: true, NuxtImg: true } } }
  );
  await flushPromises();
  return wrapper;
};

describe("A player's own results", () => {
  it("shows the score and how each question went", async () => {
    const wrapper = await open({
      data: {
        data: [
          row("Capital of France?", 1, 900),
          row("Second city?", 2, 0),
          row("Third city?", null, 0),
        ],
      },
    });
    expect(asked).toHaveBeenCalledWith(
      expect.stringMatching(/\/user_played_quizes\/played-1$/)
    );
    expect(wrapper.get(".pq-score").text()).toBe("900 pts");
    const chips = wrapper.findAll(".an-qr").map((line) => line.text());
    expect(chips).toHaveLength(3);
    expect(chips[0]).toMatch(/Capital of France\?.*Correct/);
    expect(chips[1]).toMatch(/Second city\?.*Incorrect/);
    expect(chips[2]).toMatch(/Third city\?.*Skipped/);
    // Other players' answers are the host's to see.
    expect(wrapper.text()).not.toContain("Participants");
    wrapper.unmount();
  });

  it("names the player and sets the room beside each answer", async () => {
    const room = {
      player_name: "Priya",
      duration: 30,
      room_players: 9,
      room_correct: 6,
      room_avg_response_time: 10700,
    };
    const wrapper = await open({
      data: { data: [{ ...row("Capital of France?", 1, 900), ...room }] },
    });
    expect(wrapper.get(".an-pn").text()).toBe("Priya");
    const chips = wrapper.get(".an-chips").text().replace(/\s+/g, " ");
    expect(chips).toContain("ROOM AVG. 10.7s / 30s");
    expect(chips).toContain("67% of players got it");
    wrapper.unmount();
  });

  it("says why the results are not there", async () => {
    let wrapper = await open({ pending: true });
    expect(wrapper.text()).toContain("Loading quiz results…");
    wrapper.unmount();
    wrapper = await open({ error: { data: { data: "quiz not found" } } });
    expect(wrapper.text()).toContain("These results could not be loaded");
    expect(wrapper.text()).toContain("quiz not found");
    wrapper.unmount();
    wrapper = await open({ data: { data: [] } });
    expect(wrapper.text()).toContain("No question data");
    wrapper.unmount();
  });
});
