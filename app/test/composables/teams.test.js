import { describe, expect, it } from "vitest";
import { rankTeams } from "~/composables/teams";

describe("rankTeams", () => {
  it("adds up members' scores and gives tied teams the same rank", () => {
    const rows = [
      { firstname: "Ann", score: 300, team: 1 },
      { firstname: "Bob", score: 500, team: 2 },
      { firstname: "Cy", score: 200, team: 1 },
      { firstname: "Dee", score: 100, team: 3 },
      { firstname: "Solo", score: 900 },
    ];
    expect(
      rankTeams(rows).map(({ team, score, rank }) => [team, score, rank])
    ).toEqual([
      [1, 500, 1],
      [2, 500, 1],
      [3, 100, 2],
    ]);
    expect(rankTeams(rows)[0].members).toEqual(["Ann", "Cy"]);
  });

  it("is empty for an individual quiz", () => {
    expect(rankTeams([{ firstname: "Ann", score: 300 }])).toEqual([]);
  });
});
