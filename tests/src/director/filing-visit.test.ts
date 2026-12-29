import { expect, it } from "vitest";
import {
  saidOffice,
  spokenOffice,
} from "../../../src/bench/filing-office-said";
import { readFileSync } from "node:fs";

// Every filing office in the research is said the way people say it: the
// note's gloss on whose county or town it is stays unsaid (P1, Richburg,
// South Carolina, seed a8ad5c79-cb5b-4616-b711-61b16eca1a9d, Nov 13: "You've
// found the County board of voter registration and elections of the
// candidate's home county for Richburg").
it("names every filing office without the research note's glosses", () => {
  const notes = new Set(
    [
      ...readFileSync(
        "data/research/elections/filing-requirements.json",
        "utf8",
      ).matchAll(/"filedWith": "([^"]+)"/g),
    ].map((match) => match[1]!),
  );
  expect(notes.size).toBeGreaterThan(20);
  for (const note of notes) {
    const said = spokenOffice(note);
    expect(said, note).not.toMatch(/candidate|[;()]/i);
    expect(said.split(" ").length, note).toBeGreaterThan(1);
  }
});

// An office the research names as a choice is said as the place's own kind,
// read from the races' names (Fable A, Nov 13, West Wareham, Massachusetts:
// "I'll be back at the city or town clerk soon").
it("says a choice of office as the kind of place the races are for", () => {
  const town = [{ title: "Town of Wareham Select Board" }];
  expect(saidOffice("City or town clerk", town)).toBe("Town clerk");
  expect(
    saidOffice("Town or city clerk", [{ title: "City of Hope Council" }]),
  ).toBe("City clerk");
  expect(saidOffice("City or town clerk", [{ title: "Board" }])).toBeNull();
  expect(saidOffice("Town clerk (party)", [])).toBe("Town clerk");
});
