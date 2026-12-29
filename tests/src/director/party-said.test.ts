import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { stateParties } from "../../../src/core2/modules/parties";
import { partySaid } from "../../../src/director/meeting-facts";
import placeMap from "../../../src/core2/data/places/place-map.json" with { type: "json" };

// A scene's `party` fact is the party's whole name, "the Democratic Party" or "the Partido Popular
// Democrático", so a line says "the {party}" and never adds the word itself (the CTO, Dec 22, 2026:
// so nobody reads "Party Party" or "with the Democratic").
const SEED = "party-said";
const STATES = [
  ...new Set(JSON.stringify(placeMap).match(/US-[A-Z]{2}/g) ?? []),
];
const NAMES = [
  ...new Set(
    STATES.flatMap((state) => stateParties(state, SEED).map((row) => row.name)),
  ),
];

it("says every party of every place whole, with one word for a party in it", () => {
  expect(NAMES.length).toBeGreaterThan(1);
  for (const name of NAMES)
    expect(partySaid(name).match(/part(?:y|ido)\b/gi), name).toHaveLength(1);
});

it("leaves the word Party out of every scene line that names one", () => {
  for (const bank of ["scene-talk", "scene-words"]) {
    const { parts } = JSON.parse(
      readFileSync(`data/english/parts/${bank}.json`, "utf8"),
    ) as { parts: { key: string; text: string }[] };
    const named = parts.filter((part) => part.text.includes("{party}"));
    expect(named.length, bank).toBeGreaterThan(0);
    expect(
      named.filter((part) => /\{party\} party/i.test(part.text)),
      bank,
    ).toEqual([]);
  }
});
