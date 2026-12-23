import { describe, expect, it } from "vitest";

import bank from "../../data/english/parts/loading-steps.json" with { type: "json" };
import { placeLocalities, placeStateKeys } from "../../src/core2/places";
import { coreStateName } from "../../src/core2/place-lookup";

/**
 * No loading line names a place (owner, Dec 1 and Dec 23, 2026: "I keep
 * saying, don't say the location."). A line has no slot to fill, names no
 * state or territory, and no town.
 */

/** Words the lines capitalize for an institution, which some town also bears. */
const INSTITUTIONS = new Set(["Congress", "President"]);

const stateNames = placeStateKeys().map((key) => {
  const name = coreStateName(key.replace(/^US-/, ""));
  if (!name) throw new Error(`No name for ${key}`);
  return name;
});
const townNames = new Set(
  placeStateKeys().flatMap((key) =>
    placeLocalities(key).map((row) => row.displayName.split(",")[0]!),
  ),
);
const whole = (name: string, flags: string) =>
  new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, flags);

/** What a line names, or nothing. */
export function placesNamed(text: string): string[] {
  const found: string[] = text.match(/\{[^}]*\}/g) ?? [];
  for (const name of stateNames)
    if (whole(name, "i").test(text)) found.push(name);
  // A town is a capitalized word, or a run of them, past a sentence's first word.
  for (const sentence of text.split(/[.?!]\s+/)) {
    const words = sentence
      .split(/\s+/)
      .map((w) => w.replace(/[,;:.?!'’]s?$/, ""));
    for (let from = 1; from < words.length; from += 1) {
      for (let to = from + 1; to <= words.length; to += 1) {
        const name = words.slice(from, to).join(" ");
        if (!/^[A-Z]/.test(words[to - 1]!)) break;
        if (townNames.has(name) && !INSTITUTIONS.has(name)) found.push(name);
      }
    }
  }
  return found;
}

describe("the loading lines", () => {
  it("name no place", () => {
    expect(bank.parts.length).toBeGreaterThan(0);
    const named = bank.parts.flatMap((part) =>
      placesNamed(part.text).map((name) => `"${part.text}" names ${name}`),
    );
    expect(named).toEqual([]);
  });

  it("would be caught naming one", () => {
    const town = [...townNames].find((name) => !INSTITUTIONS.has(name))!;
    const state = stateNames[0]!;
    expect(placesNamed("Printing money for {state}.")).not.toEqual([]);
    expect(placesNamed(`Printing money for ${state}.`)).not.toEqual([]);
    expect(placesNamed(`Paving one road in ${town}.`)).toContain(town);
  });
});
