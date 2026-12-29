import { describe, expect, it } from "vitest";
import { averageOf, chartOf, readPeriod } from "~/composables/reportChart";

const show = (id, started, accuracy = 50, participants = 2) => ({
  id,
  started,
  accuracy,
  participants,
});

describe("report chart", () => {
  it("reads a period from the address and refuses one that does not exist", () => {
    expect(readPeriod("2026-12")).toMatchObject({ unit: "month" });
    expect(readPeriod("2026-12-31").end).toEqual(new Date(2027, 0, 1));
    ["2026-13", "2026-02-31", "last week", ""].forEach((key) =>
      expect(readPeriod(key)).toBeNull()
    );
  });

  it("counts every player once and leaves out what nobody can be graded on", () => {
    expect(averageOf([show("a", "", 100, 3), show("b", "", 0, 1)])).toBe(75);
    expect(averageOf([show("a", "", null), show("b", "", 40)])).toBe(40);
    expect(averageOf([show("a", "", null)])).toBeNull();
  });

  it("gives a few shows a bar each, and many a bar for each month", () => {
    const few = chartOf([show("a", "2026-12-01T10:00:00")], { word: "show" });
    expect(few.unit).toBe("show");
    const many = Array.from({ length: 40 }, (_, i) =>
      show(`s${i}`, `2026-${i < 20 ? "12" : "11"}-10T10:00:00`)
    );
    const chart = chartOf(many, { word: "show" });
    expect(chart.unit).toBe("month");
    expect(chart.bars).toHaveLength(2);
    expect(chart.barOf[39]).toBe(1);
  });

  it("shortens September only where the month is short", () => {
    expect(readPeriod("2026-09").name).toBe("September 2026");
    expect(readPeriod("2026-09-08").name).toBe("8 September 2026");
  });
});
