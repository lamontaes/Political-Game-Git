/**
 * Where a race stands says only what the record holds (playtest sitting C13
 * and P34). A poll's price is shown where the poll is bought
 * (campaign-price-first.test.ts) and never among the standing lines ("Polling
 * 50 voters costs $2,250." read as the race's summary). The line that no one
 * has heard from the candidate shows only while the voting engine's record
 * says no voter has heard of them; a player people in town know is not said to
 * be unknown.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { raceStanding } from "../../../src/bench/campaign";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const core = { seed } as unknown as CoreState;
const filing = {
  id: `filing:${seed}`,
  personId: `person:${seed}`,
} as unknown as Parameters<typeof raceStanding>[1];
const race = {
  office: "a seat on the council",
  when: { general: "November 4" },
  recordIds: [`contest:${seed}`],
} as unknown as Parameters<typeof raceStanding>[4];

it(`never says a price among the race's standing lines (seed ${seed})`, () => {
  for (const heard of [undefined, 0, 3])
    for (const said of raceStanding(core, filing, undefined, [], race, heard))
      expect(said).not.toMatch(/\$\d/);
});

it(`says no one has heard from the candidate only while no voter has (seed ${seed})`, () => {
  const unknown = raceStanding(core, filing, undefined, [], race, 0);
  const known = raceStanding(core, filing, undefined, [], race, 3);
  process.stdout.write(
    `race-standing: unknown ${JSON.stringify(unknown)}; known ${JSON.stringify(known)}\n`,
  );
  expect(unknown.some((said) => /heard from you/.test(said))).toBe(true);
  expect(known.some((said) => /heard from you/.test(said))).toBe(false);
});
