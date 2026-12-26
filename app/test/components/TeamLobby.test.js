import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import TeamLobby from "~/components/TeamLobby.vue";

const mountWith = (room) =>
  mount(TeamLobby, {
    props: {
      room: { id: "r", is_host: false, team_count: 2, team: 1, ...room },
    },
  });
const members = [
  { name: "Ann", team: 1 },
  { name: "Bob", team: 1 },
];

describe("TeamLobby", () => {
  it("lets a player join only the other teams and warns about uneven sizes", () => {
    const wrapper = mountWith({ members });
    expect(wrapper.findAll("button").map((b) => b.text())).toEqual(["Join"]);
    expect(wrapper.text()).toContain("Ann, Bob");
    expect(wrapper.text()).toContain("Teams are uneven");
    expect(wrapper.find('[aria-label="Team mode"]').exists()).toBe(false);
  });

  it("shows only the host the switch while team mode is off", () => {
    const off = { members: [], team_count: 0, team: 0 };
    expect(mountWith(off).find("section").exists()).toBe(false);
    expect(
      mountWith({ ...off, is_host: true })
        .find('[aria-label="Team mode"]')
        .exists()
    ).toBe(true);
  });
});
