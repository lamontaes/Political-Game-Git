// @vitest-environment node
/**
 * School math, reading and on-time graduation from each student's own causes
 * (owner, Dec 7 and Dec 9, 2026: no real figures in the game). A tested
 * student's pull to clear the line is built from their own standing at a
 * fitted strength; a place's level is its cohort's mean chance, and nothing in
 * play stores or reads a published share. The published levels are checked
 * here only, as a band over drawn places: the medians of the states' NAEP 2024
 * grade 8 shares at or above Proficient (math 26.2 percent, reading 28.6) and
 * of the states' four-year adjusted cohort graduation rates (NCES Digest 2023
 * Table 219.46, 86 percent).
 */
import { existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import outcomes from "../../../src/core2/data/school/outcomes.json" with { type: "json" };
import parameters from "../../../src/core2/data/parameters.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import {
  cohortShare,
  schoolPassShare,
  studentsByPlace,
  type SchoolKind,
} from "../../../src/core2/school-outcomes";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.SCHOOL_SEED ?? randomBytes(8).toString("hex");
const PUBLISHED: Record<SchoolKind, number> = {
  math: 0.262,
  reading: 0.286,
  graduation: 0.86,
};
/** Drawn places per check; one place's share swings by about 0.06 either way (the fit's spread), so the mean of four by about 0.03. */
const PLACES = 4;
/** A little over two and a half times that swing either way. */
const BAND = 0.08;
const KINDS = Object.keys(PUBLISHED) as SchoolKind[];

describe("school proficiency and graduation come from each student's causes", () => {
  it("stores and reads no published share", () => {
    expect(
      existsSync(
        new URL(
          "../../../data/research/outcome-web/place-outcome-bases-2024.json",
          import.meta.url,
        ),
      ),
    ).toBe(false);
    const source = readFileSync(
      new URL("../../../src/core2/school-outcomes.ts", import.meta.url),
      "utf8",
    );
    expect(source).not.toMatch(/awaitedRateOf|place-outcome-bases|baseFor/);
    const rows = parameters as Record<string, { role?: string }>;
    for (const key of [
      "schoolMathPull",
      "schoolReadingPull",
      "schoolGraduationPull",
      "schoolPassLogPerStanding",
    ])
      expect(rows[key]?.role, key).toBe("coefficient");
  });

  it(
    `a student who stands higher has a better chance; drawn places land near the published levels (replay ${replay})`,
    { timeout: 900_000 },
    () => {
      const bookkeeping = setBookkeeping(false);
      try {
        const shares: Record<SchoolKind, number[]> = {
          math: [],
          reading: [],
          graduation: [],
        };
        const where: string[] = [];
        for (let at = 0; shares.math.length < PLACES; at += 1) {
          if (at > PLACES * 3)
            throw new Error(
              `Too few drawn places had students: ${where.join("; ")}`,
            );
          const place = drawPlace(`${replay}:${at}`, "school-from-causes");
          const { core } = buildBenchWorld(place.seed, gameStartDate(), {
            twoLevel: true,
            placeKey: place.key,
          });
          const api = coreAPI(core);
          const startYear =
            Number(core.date.slice(0, 4)) -
            (core.date.slice(5) >= "09-01" ? 0 : 1);
          const cohorts = KINDS.map((kind) =>
            [
              ...studentsByPlace(
                api,
                (outcomes.tested as Record<SchoolKind, number>)[kind],
                startYear,
                () => undefined,
              ).values(),
            ].flat(),
          );
          if (cohorts.some((students) => !students.length)) {
            where.push(`${place.name} (${place.key}): no tested students`);
            continue;
          }
          const line: string[] = [];
          KINDS.forEach((kind, i) => {
            const one = cohorts[i]![0]!;
            expect(
              schoolPassShare(api, kind, one.standing + 0.5),
              `${place.name} ${kind} standing`,
            ).toBeGreaterThan(schoolPassShare(api, kind, one.standing));
            const share = cohortShare(api, kind, cohorts[i]!)!;
            shares[kind].push(share);
            line.push(`${kind} ${share.toFixed(3)}`);
          });
          where.push(`${place.name} (${place.key}): ${line.join(", ")}`);
        }
        process.stdout.write(
          `SCHOOL (SCHOOL_SEED=${replay}) ${where.join("; ")}\n`,
        );
        const mean = (list: number[]) =>
          list.reduce((n, v) => n + v, 0) / list.length;
        for (const kind of KINDS)
          expect(
            Math.abs(mean(shares[kind]) - PUBLISHED[kind]),
            kind,
          ).toBeLessThan(BAND);
      } finally {
        setBookkeeping(bookkeeping);
      }
    },
  );
});
