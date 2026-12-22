import { describe, expect, it } from "vitest";
import {
  properName,
  spokenDate,
  spokenWhen,
} from "../../../src/director/words";

describe("how long ago is said", () => {
  it("never says a calendar date, whatever the gap", () => {
    const today = "2027-03-15";
    const said = new Set<string>();
    for (let days = 0; days < 3000; days += 1) {
      const then = new Date(Date.parse(`${today}T00:00:00Z`) - days * 864e5)
        .toISOString()
        .slice(0, 10);
      const text = spokenWhen(then, today);
      said.add(text);
      expect(text).not.toMatch(/\d/);
      expect(text).not.toMatch(/^on\b/);
    }
    // The gap slides through several phrasings, not one.
    expect(said.size).toBeGreaterThan(5);
    expect(spokenWhen(today, today)).toBe("today");
  });
});

describe("a date said aloud", () => {
  const today = "2025-06-10";
  it("is the bare day for one coming within a year", () => {
    expect(spokenDate("2025-02-01", today)).toBe("February 1");
    expect(spokenDate("2026-05-05", today)).toBe("May 5");
  });
  it("says how far off any other year is, and never its number", () => {
    expect(spokenDate("2026-11-03", today)).toBe("November 3 next year");
    expect(spokenDate("2024-11-05", today)).toBe("November 5 last year");
    expect(spokenDate("2028-11-07", today)).toBe(
      "November 7, three years from now",
    );
    expect(spokenDate("2020-11-03", today)).toBe("November 3, five years ago");
  });
});

describe("properName", () => {
  it("keeps a broadcast call sign in capitals", () => {
    expect(properName("KTKY-TV")).toBe("KTKY-TV");
    expect(properName("WNIA-TV")).toBe("WNIA-TV");
    expect(properName("KQED-FM")).toBe("KQED-FM");
  });
  it("still writes other all-capital record names word by word", () => {
    expect(properName("CENTRAL HIGH")).toBe("Central High");
    expect(properName("WEST")).toBe("West");
    expect(properName("COUNTY OF WASHINGTON treasury")).toBe(
      "County of Washington treasury",
    );
    // A whole name in capitals keeps its small words small too.
    expect(properName("COUNTY OF CARBON")).toBe("County of Carbon");
    expect(properName("TOWN OF SINCLAIR")).toBe("Town of Sinclair");
  });
});
