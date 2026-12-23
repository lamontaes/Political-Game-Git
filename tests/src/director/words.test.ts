import { describe, expect, it } from "vitest";
import {
  properName,
  spokenDate,
  spokenWhen,
  writtenDate,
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
    expect(spokenDate("2023-06-10", today)).toBe(
      "June 10, about two years ago",
    );
    expect(spokenDate("2020-11-03", today)).toBe(
      "November 3, about four and a half years ago",
    );
  });
  it("counts the time that passes, not the calendar's years", () => {
    // Fourteen months back, under thirteen months off, and nearly four years off.
    expect(spokenDate("2023-11-07", "2025-01-20")).toBe(
      "November 7, a little over a year ago",
    );
    expect(spokenDate("2027-01-05", "2025-12-15")).toBe(
      "January 5, a little over a year from now",
    );
    expect(spokenDate("2028-11-07", "2025-01-20")).toBe(
      "November 7, about four years from now",
    );
  });
  it("is never wrong by more than a few months, whatever the two days", () => {
    const YEARS: Record<string, number> = {
      "a little over a year": 1.2,
      "about a year and a half": 1.5,
      "almost two years": 1.85,
    };
    const COUNT = ["", "one", "two", "three", "four", "five", "six"];
    for (let start = 0; start < 366; start += 5)
      for (let off = 366; off < 2100; off += 7) {
        const at = (days: number) =>
          new Date(Date.UTC(2025, 0, 1 + days)).toISOString().slice(0, 10);
        const text = spokenDate(at(start + off), at(start));
        expect(text).not.toMatch(/\d{4}/);
        const span = /, (.*) from now$/.exec(text)?.[1];
        if (!span) {
          expect(text).toMatch(/ next year$/);
          continue;
        }
        const count = /^about (\w+)( and a half)? years$/.exec(span);
        const said =
          YEARS[span] ?? COUNT.indexOf(count![1]!) + (count![2] ? 0.5 : 0);
        expect(Math.abs(said - off / 365.25), text).toBeLessThan(0.36);
      }
  });
  it("keeps the year where it is written", () => {
    expect(writtenDate("2028-11-07", "2025-01-20")).toBe("November 7, 2028");
    expect(writtenDate("2025-11-04", "2025-01-20")).toBe("November 4");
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
