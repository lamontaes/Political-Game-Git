import { describe, expect, it } from "vitest";
import {
  ageOnDate,
  dateAtAge,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import {
  ageOnText,
  birthdayAtText,
} from "../../../src/core2/counted-news-views";

/** Every birth date the counted groups read, against the kernel's own validated reads. */
const births = [
  "1925-02-28",
  "1925-03-01",
  "1928-02-29",
  "1960-02-29",
  "1900-02-28",
  "2000-02-29",
  "2004-02-29",
  "1999-12-31",
  "2007-01-01",
  "1984-07-15",
  "2025-01-20",
  "2025-06-30",
];
const dates = [
  "2024-12-21",
  "2025-01-20",
  "2025-02-27",
  "2025-02-28",
  "2025-03-01",
  "2026-02-28",
  "2026-03-01",
  "2028-02-28",
  "2028-02-29",
  "2028-03-01",
  "2100-02-28",
  "2100-03-01",
  "2000-02-29",
  "2031-12-31",
  "2099-01-01",
];

describe("the counted news groups read ages and birthdays from the text of valid dates", () => {
  it("gives the same age as the kernel's validated read for every pair", () => {
    for (const birth of births)
      for (const date of dates)
        if (birth <= date)
          expect(ageOnText(birth, date), `${birth} on ${date}`).toBe(
            ageOnDate(birth, date),
          );
  });
  it("gives the same birthday as the kernel's for every age, including leap days", () => {
    for (const birth of births)
      for (let years = 0; years <= 120; years += 1)
        expect(birthdayAtText(birth, years), `${birth} at ${years}`).toBe(
          dateAtAge(makeIsoDate(birth), years),
        );
  });
});
