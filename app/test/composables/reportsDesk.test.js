import { expect, it } from "vitest";
import { accuracyTone } from "~/composables/reportsDesk";

it("gives a good and a poor result different colours", () => {
  expect(accuracyTone(90)).not.toBe(accuracyTone(10));
});
