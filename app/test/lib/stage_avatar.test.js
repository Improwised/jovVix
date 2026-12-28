import { describe, expect, it } from "vitest";
import { AVATAR_COLORS, avatarColorFor } from "@/lib/stage/avatar";

describe("avatarColorFor", () => {
  it("gives a name the same colour every time", () => {
    expect(avatarColorFor("Asha")).toBe(avatarColorFor("Asha"));
  });

  it("always picks one of the stage's avatar colours", () => {
    ["Asha", "Bartholomew12", "", "ñandú", "😀"].forEach((name) => {
      expect(AVATAR_COLORS).toContain(avatarColorFor(name));
    });
  });

  it("copes with a missing name", () => {
    expect(AVATAR_COLORS).toContain(avatarColorFor(undefined));
  });

  it("spreads different names over more than one colour", () => {
    const names = ["Asha", "Bala", "Chirag", "Devi", "Esha", "Farhan"];
    expect(new Set(names.map(avatarColorFor)).size).toBeGreaterThan(1);
  });
});
