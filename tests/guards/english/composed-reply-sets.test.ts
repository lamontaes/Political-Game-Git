import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { onlyAcknowledges } from "../../../src/english/composed-checks";
import type {
  WrittenPage,
  PageTalk,
} from "../../../src/director/pages/page-format";
import {
  viewTalk,
  answerTalk,
  silentTalk,
  meaningsFor,
  type MeaningRow,
} from "../../../src/director/pages/page-talk";
import firstShiftOwner from "../../../data/english/exchanges/A002-owner.json";
import facts from "../../../data/english/pages/facts.json";
import refused from "../../../data/english/pages/refused.json";

import spots from "../../../src/director/data/spots.json";

// All written picks must resolve. The acknowledgment rule concerns replies
// offered in play. Include the spot registry and the direct bench readers.
// opening-talk and donor-receipt read only specific parts of their pages.
const registered = new Set(spots.spots.map((row) => row.page));
const direct = new Set([
  "B023",
  "B003b",
  "H068",
  "B007b",
  "B008c",
  "B009b",
  "O080",
]);
function inPlay(code: string, part: number) {
  return (
    registered.has(code) ||
    direct.has(code) ||
    (code === "O101" && [7, 138, 216, 711].includes(part)) ||
    (code === "H122" && [478, 530, 726].includes(part))
  );
}

it("can answer every offered pick and silence from the same page and facts", () => {
  const dir = path.resolve(import.meta.dirname, "../../../data/english/pages");
  const seen = new Set<string>();
  const live = new Set<string>();
  const bare = new Set<string>();
  const excluded: Record<string, readonly string[]> = refused.parts;
  for (const file of readdirSync(dir).filter((f) =>
    /^[A-Z].*\.json$/.test(f),
  )) {
    const page: WrittenPage = JSON.parse(
      readFileSync(path.join(dir, file), "utf8"),
    );
    const code = page.code;
    expect(file).toBe(code + ".json");
    expect(refused.pages).not.toContain(code);
    const means = meaningsFor(code, facts.rows as MeaningRow[]);
    for (const part of page.parts) {
      if (excluded[code]?.includes(part.id)) continue;
      const talks =
        code === "A002" && part.at === 192
          ? [firstShiftOwner as PageTalk]
          : part.talks;
      for (const talk of talks)
        for (const known of [true, false, undefined]) {
          const world = {
            fact: () => known,
            fill: (key: string) => (known === undefined ? undefined : key),
          };
          const view = viewTalk(talk, means, world);
          if (!view) continue;
          expect(new Set(view.picks.map((p) => p.at)).size).toBe(
            view.picks.length,
          );
          for (const pick of view.picks) {
            const id = code + ":" + pick.at;
            seen.add(id);
            if (inPlay(code, part.at)) live.add(id);
            expect(pick.text.trim(), id).not.toBe("");
            expect(answerTalk(talk, pick.at, means, world), id).not.toBeNull();
            if (
              inPlay(code, part.at) &&
              !pick.act &&
              onlyAcknowledges(pick.text)
            )
              bare.add(id);
          }
          if (view.silence)
            expect(silentTalk(talk, means, world)).not.toBeNull();
        }
    }
  }
  expect(seen.size).toBeGreaterThanOrEqual(live.size);
  expect(live.size).toBeGreaterThan(0);
  expect([...bare]).toEqual([]);
});
it("tells a bare acknowledgment from an answer that says something", () => {
  // Fixtures in our own words: the check fails the first kind, never the second.
  for (const bare of ["Okay.", "Sure.", "Alright, yes.", "Good to know."])
    expect(onlyAcknowledges(bare), bare).toBe(true);
  for (const answer of [
    "I will bring the sign-up sheets Thursday.",
    "Not before the budget vote.",
    "Sure, if the clerk signs off first.",
  ])
    expect(onlyAcknowledges(answer), answer).toBe(false);
});
