import { describe, it, expect } from "vitest";
import { decodeQuizTitle } from "~/composables/quizTitle";

describe("decodeQuizTitle", () => {
  it("decodes legacy URL-encoded titles", () => {
    expect(decodeQuizTitle("Maps%20and%20Rivers")).toBe("Maps and Rivers");
    expect(decodeQuizTitle("Space%20Quiz")).toBe("Space Quiz");
  });

  it("keeps titles with literal percent signs intact without throwing", () => {
    expect(decodeQuizTitle("100% Math")).toBe("100% Math");
    expect(decodeQuizTitle("50% off & 100%")).toBe("50% off & 100%");
    expect(decodeQuizTitle("Quiz %")).toBe("Quiz %");
  });

  it("preserves plus signs and handles empty values", () => {
    expect(decodeQuizTitle("C++ Basics")).toBe("C++ Basics");
    expect(decodeQuizTitle("")).toBe("");
    expect(decodeQuizTitle(null)).toBe("");
    expect(decodeQuizTitle(undefined)).toBe("");
  });
});
