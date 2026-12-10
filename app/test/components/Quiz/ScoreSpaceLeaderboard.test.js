import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ScoreSpace from "~/components/Quiz/ScoreSpace.vue";

const row = (position) => ({
  rank: position,
  score: 1000 - position,
  username: `user${position}`,
  firstname: `Player ${position}`,
  img_key: "Eden",
  streak_count: 0,
});

const mountWith = (positions, extra = {}) =>
  mount(ScoreSpace, {
    props: {
      data: {
        event: "show_score",
        data: {
          duration: 20,
          options: {},
          rankList: positions.map(row),
          ...extra,
        },
      },
      userName: "user17",
    },
    global: { stubs: { NuxtImg: true, CodeBlockComponent: true } },
  });

const topTen = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe("ScoreSpace player leaderboard", () => {
  it("separates the player's own row from a trimmed list", () => {
    const text = mountWith([...topTen, 17], {
      leaderboardSize: 10,
      totalRanked: 25,
    }).text();

    expect(text).toContain("Top 10 of 25 players");
    expect(text.indexOf("Your position")).toBeGreaterThan(
      text.indexOf("Player 10")
    );
    expect(text.indexOf("Player 17")).toBeGreaterThan(
      text.indexOf("Your position")
    );
  });

  it("shows no separator when the player is already in the top rows", () => {
    const text = mountWith(topTen, {
      leaderboardSize: 10,
      totalRanked: 25,
    }).text();

    expect(text).toContain("Top 10 of 25 players");
    expect(text).not.toContain("Your position");
  });

  it("shows a full list without a caption or separator", () => {
    const text = mountWith([...topTen, 11, 12]).text();

    expect(text).toContain("Player 12");
    expect(text).not.toContain("players");
    expect(text).not.toContain("Your position");
  });
});
