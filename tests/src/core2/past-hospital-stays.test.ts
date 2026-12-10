// @vitest-environment node
/**
 * A person's nights in hospital before the start come from their own causes
 * (owner, Dec 7, 2026: no real figures in the game): every adult's pull,
 * growing with age, and each adult condition they hold that year by the
 * health engine's condition pack. Nothing in play stores or reads a
 * published share. The National Health Interview Survey's yearly shares are
 * checked here only, as a band over drawn places' adults: NCHS Summary
 * Health Statistics 2018, Table P-10a, with one or more overnight stays in
 * the past 12 months, 5.8, 7.7 and 16.7 percent at 18 to 44, 45 to 64 and 65
 * and over, less the stays for childbirth (about 0.851 of all stays: men's
 * age-adjusted share over everyone's, 6.3 over 7.4 percent, same table).
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import pastRows from "../../../src/core2/data/past/parameters.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { hospitalStayPulls } from "../../../src/core2/past-health";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.HOSPITAL_SEED ?? randomBytes(8).toString("hex");
const NOT_BIRTH = 0.851;
const PUBLISHED = [
  { low: 18, high: 45, share: 0.058 * NOT_BIRTH },
  { low: 45, high: 65, share: 0.077 * NOT_BIRTH },
  { low: 65, high: 200, share: 0.167 * NOT_BIRTH },
] as const;
/** Drawn places' adults land within this share of the published level in each band (the fit's places sat within about 25 percent). */
const BAND = 0.35;
const PLACES = 2;

describe("past hospital stays come from each person's own causes", () => {
  it("stores no published share", () => {
    const rows = pastRows as Record<string, { role?: string }>;
    for (const key of Object.keys(rows))
      expect(key).not.toMatch(/^pastHospitalStay(Share|NotBirth)/);
    for (const key of [
      "pastHospitalStayPullPerYear",
      "pastHospitalStayLogPerYearOfAge",
      "pastHospitalStayPullPerCondition",
    ])
      expect(rows[key]?.role, key).toBe("coefficient");
  });

  it(
    `drawn places' adults land near the published yearly shares by age (replay ${replay})`,
    { timeout: 900_000 },
    () => {
      const bookkeeping = setBookkeeping(false);
      try {
        const sums = PUBLISHED.map(() => ({ people: 0, share: 0 }));
        const where: string[] = [];
        for (let at = 0; at < PLACES; at += 1) {
          const place = drawPlace(`${replay}:${at}`, "past-hospital-stays");
          const { core } = buildBenchWorld(place.seed, gameStartDate(), {
            twoLevel: true,
            placeKey: place.key,
          });
          const adult = coreAPI(core).parameter("votingAge");
          let adults = 0;
          for (const person of core.people.values()) {
            if (!person.alive) continue;
            const age = ageOnDate(
              makeIsoDate(person.birthDate),
              makeIsoDate(core.startedAt),
            );
            if (age < adult) continue;
            adults += 1;
            // The pull of the year they are in now.
            const pull = hospitalStayPulls(core, person, adult, age + 1).at(
              -1,
            )!;
            expect(pull, person.id).toBeGreaterThan(0);
            const band = PUBLISHED.findIndex(
              (row) => age >= row.low && age < row.high,
            );
            sums[band]!.people += 1;
            sums[band]!.share += 1 - Math.exp(-pull);
          }
          where.push(`${place.name} (${place.key}): ${adults} adults`);
        }
        const lines = PUBLISHED.map((row, i) => {
          const share = sums[i]!.share / sums[i]!.people;
          return { row, share };
        });
        process.stdout.write(
          `PAST-HOSPITAL (HOSPITAL_SEED=${replay}) ${where.join("; ")}: ${lines.map(({ row, share }) => `${row.low}+ ${(100 * share).toFixed(2)}% against ${(100 * row.share).toFixed(2)}%`).join("; ")}\n`,
        );
        for (const { row, share } of lines)
          expect(
            Math.abs(share / row.share - 1),
            `${row.low} to ${row.high - 1}`,
          ).toBeLessThan(BAND);
        // Older adults, who hold more conditions and carry more pull, stay more.
        expect(lines[2]!.share).toBeGreaterThan(lines[0]!.share);
      } finally {
        setBookkeeping(bookkeeping);
      }
    },
  );
});
