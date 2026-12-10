// @vitest-environment node
/**
 * The college step from each graduate's own causes (owner, Dec 7, 2026: no
 * real figures in the game). A graduate's pull to enroll, and an enrolled
 * graduate's pull to complete, are built from their own standing and their
 * household's income fifth at fitted strengths; nothing in play stores or
 * reads a published share. The published national levels are checked here
 * only, as a band over drawn places: the NCES immediate enrollment rate (62
 * percent of recent high school completers, Condition of Education 2024) and
 * the six-year bachelor's completion rate (64 percent, Condition of
 * Education 2022).
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import outcomes from "../../../src/core2/data/school/outcomes.json" with { type: "json" };
import parameters from "../../../src/core2/data/parameters.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import {
  collegePull,
  studentsByPlace,
  type Student,
} from "../../../src/core2/school-outcomes";
import { coreAPI } from "../../../src/core2/state";
import type { CoreAPI } from "../../../src/core2/types";

const replay = process.env.COLLEGE_SEED ?? randomBytes(8).toString("hex");
/** NCES, Condition of Education 2024, Immediate College Enrollment Rate. */
const PUBLISHED_ENROLLMENT = 0.62;
/** NCES, Condition of Education 2022, six-year graduation rate of first-time, full-time bachelor's seekers. */
const PUBLISHED_COMPLETION = 0.64;
/** Drawn places per check; one place's class swings by about 0.11 either way, so the mean of four by about 0.055. */
const PLACES = 4;
/** About two and a half times that swing either way. */
const BAND = 0.14;
/** The senior grade (twelfth) and the share of a senior class that graduates nationally (NCES ACGR, 87 percent), used only to set aside the lowest-standing seniors before the check. */
const SENIOR_GRADE = 12;
const GRADUATING = 0.87;

const share = (pull: number) => 1 - Math.exp(-pull);

/** A class's graduates as the graduation step would leave them: each income fifth's lowest-standing seniors set aside. */
function graduatesOf(seniors: readonly Student[]): Student[] {
  const out: Student[] = [];
  for (const fifth of new Set(seniors.map((s) => s.fifth))) {
    const list = seniors
      .filter((s) => s.fifth === fifth)
      .sort((a, b) => b.standing - a.standing);
    let left = GRADUATING * list.reduce((n, s) => n + s.weight, 0);
    for (const s of list) {
      const weight = Math.min(s.weight, Math.max(0, left));
      left -= weight;
      if (weight > 0) out.push({ ...s, weight });
    }
  }
  return out;
}

/** One class's enrollment share and its enrolled graduates' completion share, from the engine's own pulls. */
function classShares(api: CoreAPI, graduates: readonly Student[]) {
  let weight = 0;
  let enrolled = 0;
  let completed = 0;
  for (const s of graduates) {
    const enroll = share(collegePull(api, "Enrollment", s));
    weight += s.weight;
    enrolled += s.weight * enroll;
    completed += s.weight * enroll * share(collegePull(api, "Completion", s));
  }
  return { enrollment: enrolled / weight, completion: completed / enrolled };
}

describe("college enrollment and completion come from each graduate's causes", () => {
  it("stores and reads no published share", () => {
    const college = outcomes.college as Record<string, unknown>;
    expect(college).not.toHaveProperty("enrollment");
    expect(college).not.toHaveProperty("completion");
    const source = readFileSync(
      new URL("../../../src/core2/school-outcomes.ts", import.meta.url),
      "utf8",
    );
    expect(source).not.toMatch(/worldRateFactor|share\.value|clearByStanding/);
    const rows = parameters as Record<string, { role?: string }>;
    for (const step of ["Enrollment", "Completion"])
      for (const key of ["Pull", "LogPerStanding", "LogPerIncomeFifth"])
        expect(rows[`college${step}${key}`]?.role, `college${step}${key}`).toBe(
          "coefficient",
        );
    expect(rows).not.toHaveProperty(
      "worldBaseRateCollegeEnrollmentSpreadShare",
    );
    expect(rows).not.toHaveProperty(
      "worldBaseRateCollegeCompletionSpreadShare",
    );
  });

  it(
    `a graduate who stands higher, or whose household sits in a higher fifth, pulls harder toward both steps; drawn places land near the published levels (replay ${replay})`,
    { timeout: 900_000 },
    () => {
      const bookkeeping = setBookkeeping(false);
      try {
        const enrollment: number[] = [];
        const completion: number[] = [];
        const where: string[] = [];
        for (let at = 0; enrollment.length < PLACES; at += 1) {
          if (at > PLACES * 3)
            throw new Error(
              `Too few drawn places had seniors: ${where.join("; ")}`,
            );
          const place = drawPlace(`${replay}:${at}`, "college-from-causes");
          const { core } = buildBenchWorld(place.seed, gameStartDate(), {
            twoLevel: true,
            placeKey: place.key,
          });
          const api = coreAPI(core);
          const startYear =
            Number(core.date.slice(0, 4)) -
            (core.date.slice(5) >= "09-01" ? 0 : 1);
          const seniors = [
            ...studentsByPlace(
              api,
              SENIOR_GRADE,
              startYear,
              () => undefined,
            ).values(),
          ].flat();
          if (!seniors.length) {
            where.push(`${place.name} (${place.key}): no seniors`);
            continue;
          }
          // The relationships, on one of this world's own graduates.
          const one = seniors[0]!;
          for (const step of ["Enrollment", "Completion"] as const) {
            const pull = collegePull(api, step, one);
            expect(
              collegePull(api, step, { ...one, standing: one.standing + 0.5 }),
              `${place.name} ${step} standing`,
            ).toBeGreaterThan(pull);
            expect(
              collegePull(api, step, { ...one, fifth: one.fifth + 1 }),
              `${place.name} ${step} fifth`,
            ).toBeGreaterThan(pull);
          }
          const shares = classShares(api, graduatesOf(seniors));
          enrollment.push(shares.enrollment);
          completion.push(shares.completion);
          where.push(
            `${place.name} (${place.key}): ${seniors.length} seniors, enroll ${shares.enrollment.toFixed(3)}, complete ${shares.completion.toFixed(3)}`,
          );
        }
        const mean = (list: number[]) =>
          list.reduce((n, v) => n + v, 0) / list.length;
        process.stdout.write(
          `COLLEGE (COLLEGE_SEED=${replay}) ${where.join("; ")}\n`,
        );
        expect(Math.abs(mean(enrollment) - PUBLISHED_ENROLLMENT)).toBeLessThan(
          BAND,
        );
        expect(Math.abs(mean(completion) - PUBLISHED_COMPLETION)).toBeLessThan(
          BAND,
        );
      } finally {
        setBookkeeping(bookkeeping);
      }
    },
  );
});
