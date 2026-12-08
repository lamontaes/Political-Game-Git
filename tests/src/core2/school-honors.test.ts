/**
 * School honors. The data rows carry a tag and a source for every number;
 * the calendar days are the real ones; the signing is won by each senior on
 * their own pull (the fitted strength times the exponential of their honor
 * score) against their own seeded line, a counted senior's household weight
 * at the integrated share 1 - exp(-pull) carried and cleared in rank order,
 * so a small town gets a signing every few years and never on a threshold. A
 * played world decides the signing day from its own seniors, keeps the row
 * and the public `school.honor` event, and the press wire holds an item for
 * the event; its seniors' signings a year land near the NCAA's entering
 * Division I class over the public school seniors, a level checked here and
 * nowhere in play.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import honorsData from "../../../src/core2/data/school/honors.json" with { type: "json" };
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { lawChain } from "../../../src/core2/modules/laws";
import { PRESS_MODULE_ID } from "../../../src/core2/modules/press";
import { allPlaces, placesUnder } from "../../../src/core2/place-map";
import parameters from "../../../src/core2/data/parameters.json" with { type: "json" };
import {
  crownRegions,
  crownWinners,
  HONORS,
  honorPull,
  honorScore,
  honorsOn,
  isHonorDay,
  pullHonor,
  regionOf,
  SCHOOL_HONOR_EVENT,
  type SchoolHonorRow,
} from "../../../src/core2/school-honors";
import { SCHOOL_MODULE_ID } from "../../../src/core2/school-measures";
import {
  schoolStartYear,
  studentsByPlace,
  type Student,
} from "../../../src/core2/school-outcomes";
import { STOPGAPS } from "../../../src/core2/stopgaps";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.SCHOOL_HONORS_SEED || randomBytes(8).toString("hex");
const place = drawPlace(seed, "school-honors");

const student = (id: string, standing: number, weight = 1): Student => ({
  id,
  weight,
  fifth: 2,
  standing,
  full: weight === 1,
});

describe("the honors data rows", () => {
  it("tags every pull or winner count, day and grade list and names its source", () => {
    expect(HONORS.map((honor) => honor.key)).toEqual([
      "spelling-bee-regional",
      "spelling-bee-local",
      "division-one-signing",
    ]);
    for (const honor of HONORS) {
      // Each honor rests on a pull each student wins on their own or on a
      // count of winners per place.
      const basis = honor.pull ?? honor.winners;
      expect(basis, honor.key).toBeDefined();
      expect(["SOURCED", "ESTIMATED"]).toContain(basis!.tag);
      if (honor.winners) expect(basis!.source).toMatch(/https:\/\//);
      expect(basis!.derivation.length).toBeGreaterThan(40);
    }
    for (const honor of honorsData.honors) {
      expect(["SOURCED", "ESTIMATED"]).toContain(honor.gradesTag);
      expect(honor.gradesSource.length).toBeGreaterThan(40);
      expect(["SOURCED", "ESTIMATED"]).toContain(honor.day.tag);
      expect(honor.day.source).toMatch(/\(fetched Oct 29, 2026\)/);
    }
  });

  it("reads the signing's strength from a cited coefficient row inside its spread, and keeps every stopgap it names registered", () => {
    const known = new Set(STOPGAPS.map((row) => row.id));
    const rows = parameters as unknown as Record<
      string,
      {
        value: number;
        role?: string;
        citation: string;
        spread: { low: number; high: number };
      }
    >;
    for (const honor of HONORS) {
      if (honor.pull) {
        const row = rows[honor.pull.strengthParameter]!;
        expect(row, honor.pull.strengthParameter).toBeDefined();
        expect(row.role).toBe("coefficient");
        expect(row.citation).toMatch(/https:\/\//);
        expect(row.value).toBeGreaterThanOrEqual(row.spread.low);
        expect(row.value).toBeLessThanOrEqual(row.spread.high);
      }
      for (const id of honor.stopgaps) expect(known.has(id)).toBe(true);
      // An honor ranked by traits says where the traits come from.
      if (honor.traits.length) expect(honor.stopgaps.length).toBeGreaterThan(0);
    }
    expect(known.has(honorsData.stopgaps.noHistory)).toBe(true);
    // No published count of signings or seniors is left in the honors file,
    // and the national-rate stopgap is gone with the rate.
    expect(JSON.stringify(honorsData)).not.toMatch(
      /winnersPerYear|studentsNationally|"rate"/,
    );
    expect(known.has("SG-SCHOOL-honors-national-rates")).toBe(false);
  });

  it("gives the local bee one winner a place and no rate, in the regional bee's grades", () => {
    const local = HONORS.find((h) => h.key === "spelling-bee-local")!;
    const regional = HONORS.find((h) => h.key === "spelling-bee-regional")!;
    expect(local.winners!.perPlace).toBe(1);
    expect(local.pull).toBeUndefined();
    expect(local.tier).toBe("local");
    expect(regional.tier).toBe("regional");
    expect(local.grades).toEqual(regional.grades);
  });

  it("gives the regional bee no national rate: its field is the local bee's champions, one crowned a region", () => {
    const local = HONORS.find((h) => h.key === "spelling-bee-local")!;
    const regional = HONORS.find((h) => h.key === "spelling-bee-regional")!;
    expect(regional.pull).toBeUndefined();
    expect(regional.winners!.field).toBe(local.key);
    expect(regional.winners!.perRegion).toBe(1);
    expect(local.followedBy).toBe(regional.key);
    // No published count of winners or students is left on the row.
    expect(JSON.stringify(regional)).not.toMatch(
      /winnersPerYear|studentsNationally/,
    );
  });
});

describe("a region's bee among the local champions", () => {
  // Two towns the place map seats under one county, and a town of another
  // county, drawn from the map by the test's seed.
  const counties = allPlaces().filter(
    (row) =>
      row.level === "county" &&
      placesUnder(row.id).filter((t) => t.level === "town").length >= 2,
  );
  const county =
    counties[Number.parseInt(seed.slice(0, 8), 16) % counties.length]!;
  const [a, b] = placesUnder(county.id).filter((t) => t.level === "town");
  const other = allPlaces().find(
    (row) => row.level === "town" && regionOf(row.id) !== county.id,
  )!;

  it("seats a town's champions in its county, and a place the map does not know in itself", () => {
    expect(regionOf(a!.id)).toBe(county.id);
    expect(regionOf(b!.id)).toBe(county.id);
    expect(regionOf("no-such-place")).toBe("no-such-place");
  });

  it("crowns the highest-ranked champion of each county, so a town's champion goes on only by beating the others", () => {
    const entrants = new Map<string, Student[]>([
      [a!.id, [student("a1", 0.6)]],
      [b!.id, [student("b1", 0.8)]],
      [other.id, [student("o1", 0.1)]],
    ]);
    const crowned = crownRegions(entrants, (s) => s.standing, 1);
    expect(crowned.get(county.id)!.crowned.map((s) => s.id)).toEqual(["b1"]);
    expect(crowned.get(county.id)!.field).toBe(2);
    // The other county's lone champion is not beaten by a stronger one elsewhere.
    expect(crowned.get(regionOf(other.id))!.crowned.map((s) => s.id)).toEqual([
      "o1",
    ]);
    // Alone in its county, the first town's champion would have gone on.
    const alone = crownRegions(
      new Map([[a!.id, [student("a1", 0.6)]]]),
      (s) => s.standing,
      1,
    );
    expect(alone.get(county.id)!.crowned.map((s) => s.id)).toEqual(["a1"]);
  });
});

describe("the honors calendar", () => {
  it("decides the spelling bee on March 1 and the signing on the first Wednesday of December", () => {
    const spelling = HONORS.find((h) => h.key === "spelling-bee-regional")!;
    const signing = HONORS.find((h) => h.key === "division-one-signing")!;
    expect(isHonorDay("2026-03-01", spelling.day)).toBe(true);
    expect(isHonorDay("2026-03-02", spelling.day)).toBe(false);
    // The place's own bee comes before the regional: February 7.
    const local = HONORS.find((h) => h.key === "spelling-bee-local")!;
    expect(isHonorDay("2026-02-07", local.day)).toBe(true);
    expect(isHonorDay("2026-02-08", local.day)).toBe(false);
    expect(local.day.month < spelling.day.month).toBe(true);
    // The signing days ESPN reported: December 3, 2025 and December 4, 2024.
    for (const day of ["2025-12-03", "2024-12-04", "2026-12-02"])
      expect(isHonorDay(day, signing.day)).toBe(true);
    // Not another Wednesday of the month, another month, or another weekday.
    for (const day of [
      "2025-12-10",
      "2025-12-31",
      "2025-12-04",
      "2025-02-05",
      "2025-11-05",
    ])
      expect(isHonorDay(day, signing.day)).toBe(false);
  });

  it("finds the honors due on a day, and none on an ordinary one", () => {
    expect(honorsOn("2025-12-03").map((h) => h.key)).toEqual([
      "division-one-signing",
    ]);
    expect(honorsOn("2025-03-01").map((h) => h.key)).toEqual([
      "spelling-bee-regional",
    ]);
    expect(honorsOn("2025-02-07").map((h) => h.key)).toEqual([
      "spelling-bee-local",
    ]);
    expect(honorsOn("2025-06-17")).toEqual([]);
    // Every day of a year but the honors' own days answers none.
    let due = 0;
    for (let day = makeIsoDate("2025-01-01"); day < "2026-01-01";) {
      due += honorsOn(day).length;
      day = addDays(day, 1);
    }
    expect(due).toBe(HONORS.length);
  });
});

describe("a signing won on each senior's own pull", () => {
  const strength = 0.01;
  const score = (s: Student) => s.standing;
  // A line no pull reaches, and one any pull does.
  const never = () => Number.POSITIVE_INFINITY;
  const always = () => 0;

  it("grows a senior's pull with their score on the log scale, with no intercept", () => {
    expect(honorPull(strength, 0)).toBe(strength);
    expect(honorPull(strength, 1) / honorPull(strength, 0)).toBeCloseTo(
      Math.E,
      12,
    );
    // No threshold: a higher score always pulls a little more.
    for (let x = -2; x < 3; x += 0.25)
      expect(honorPull(strength, x + 0.01)).toBeGreaterThan(
        honorPull(strength, x),
      );
    expect(honorPull(2 * strength, 1)).toBeCloseTo(2 * honorPull(strength, 1));
  });

  it("signs a full senior when their pull reaches their own line, and no one else", () => {
    const seniors = [student("c", 0.2), student("a", 0.9), student("b", 0.5)];
    // Each senior's line sits between the pulls of b and a.
    const between = (honorPull(strength, 0.9) + honorPull(strength, 0.5)) / 2;
    const result = pullHonor(seniors, score, strength, () => between, 0);
    expect(result.cleared.map((s) => s.id)).toEqual(["a"]);
    expect(pullHonor(seniors, score, strength, never, 0).cleared).toEqual([]);
    expect(
      pullHonor(seniors, score, strength, always, 0).cleared.map((s) => s.id),
    ).toEqual(["a", "b", "c"]);
    // Full seniors keep no carry: their own lines decide them.
    expect(result.owedBefore).toBe(0);
    expect(result.owedAfter).toBe(0);
    // The place's expected count is every senior's integrated share.
    const shares = seniors.reduce(
      (n, s) => n + (1 - Math.exp(-honorPull(strength, s.standing))),
      0,
    );
    expect(result.expected).toBeCloseTo(shares, 12);
    expect(result.total).toBe(3);
  });

  it("owes a counted senior's household weight at the share 1 - exp(-pull), carried until it covers them, top rank first", () => {
    const students = [student("top", 0.9, 3), student("next", 0.2, 2)];
    const owed = (s: Student) =>
      s.weight * (1 - Math.exp(-honorPull(strength, s.standing)));
    const today = owed(students[0]!) + owed(students[1]!);
    const short = pullHonor(students, score, strength, never, 2.5);
    expect(short.cleared).toEqual([]);
    expect(short.owedBefore).toBeCloseTo(2.5 + today, 12);
    expect(short.owedAfter).toBeCloseTo(short.owedBefore, 12);
    const enough = pullHonor(students, score, strength, never, 3);
    expect(enough.cleared.map((s) => s.id)).toEqual(["top"]);
    expect(enough.owedAfter).toBeCloseTo(3 + today - 3, 12);
    // A counted senior is never decided by a line.
    expect(pullHonor(students, score, strength, always, 0).cleared).toEqual([]);
  });

  it("is monotone: a stronger pull never un-signs a senior", () => {
    const seniors = Array.from({ length: 9 }, (_, i) =>
      student(`s${i}`, i / 10, i % 3 === 0 ? 2 : 1),
    );
    const lines = (s: Student) => (Number(s.id.slice(1)) + 1) / 40;
    let before = new Set<string>();
    for (let k = 0.001; k < 0.2; k *= 1.5) {
      const now = new Set(
        pullHonor(seniors, score, k, lines, 1).cleared.map((s) => s.id),
      );
      for (const id of before) expect(now.has(id)).toBe(true);
      before = now;
    }
  });

  it("gives a town of counted seniors a signing every few years, and loses nothing it owed", () => {
    // Thirteen counted seniors, one household each.
    const seniors = Array.from({ length: 13 }, (_, i) => ({
      ...student(`s${i}`, i / 13),
      full: false,
    }));
    let owed = 0;
    let signed = 0;
    let expected = 0;
    const years: number[] = [];
    for (let year = 1; year <= 40; year += 1) {
      const result = pullHonor(seniors, score, strength, never, owed);
      owed = result.owedAfter;
      expected += result.expected;
      if (result.cleared.length) years.push(year);
      signed += result.cleared.length;
      // What was expected is either signed or still owed.
      expect(signed + owed).toBeCloseTo(expected, 9);
    }
    // The first signing comes when a senior's worth has built up, not on a roll.
    expect(years[0]).toBe(Math.ceil(1 / (expected / 40)));
    expect(years.length).toBeGreaterThanOrEqual(3);
  });

  it("crowns the local bee's one winner: the highest-ranked student, counted once however many a household stands for", () => {
    const entrants = [
      student("c", 0.2),
      student("a", 0.9, 3),
      student("b", 0.5),
    ];
    const result = crownWinners(entrants, (s) => s.standing, 1);
    expect(result.crowned.map((s) => s.id)).toEqual(["a"]);
    expect(result.ranked.map((s) => s.id)).toEqual(["a", "b", "c"]);
    // The winner is one student though their household stands for three.
    expect(result.crowned).toHaveLength(1);
    expect(result.total).toBe(5);
    // A tie goes to the lower id, and a place with no entrants crowns no one.
    const tied = [student("z", 0.4), student("m", 0.4)];
    expect(
      crownWinners(tied, (s) => s.standing, 1).crowned.map((s) => s.id),
    ).toEqual(["m"]);
    expect(crownWinners([], (s) => s.standing, 1).crowned).toEqual([]);
  });

  it("ranks a signing by the athletic traits as well as the standing, and a spelling bee by standing alone", () => {
    const signing = HONORS.find((h) => h.key === "division-one-signing")!;
    const spelling = HONORS.find((h) => h.key === "spelling-bee-regional")!;
    const driven = Object.fromEntries(signing.traits.map((t) => [t, 2]));
    const idle = Object.fromEntries(signing.traits.map((t) => [t, -2]));
    // Equal standing: the competitive, persistent student ranks above the idle one.
    expect(honorScore(0.5, driven, signing, 0.5)).toBeGreaterThan(
      honorScore(0.5, idle, signing, 0.5),
    );
    // The spelling bee names no traits: the same two students tie on standing.
    expect(honorScore(0.5, driven, spelling, 0.5)).toBe(
      honorScore(0.5, idle, spelling, 0.5),
    );
    // A student with no recorded traits is not penalized as an idle one.
    expect(honorScore(0.5, undefined, signing, 0.5)).toBe(0.5);
  });
});

describe(`a played world's honors in ${place.name}, ${place.state} (seed ${seed})`, () => {
  it("decides the signing day from the town's own seniors, keeps the row and the public event, and puts it on the press wire", () => {
    setBookkeeping(false);
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const town = lawChain(api).townPlaceId;
    const carry = api.moduleState(SCHOOL_MODULE_ID).table("carry");
    const honors = api.moduleState(SCHOOL_MODULE_ID).table("honors");
    const rows = () => honors.rows() as unknown as SchoolHonorRow[];

    // The place's own bee, February 7: one winner for the town, the
    // highest-ranked of its students of grades 5 to 8.
    const local = HONORS.find((h) => h.key === "spelling-bee-local")!;
    advanceCore(core, makeIsoDate("2025-02-08"));
    const startYear = schoolStartYear("2025-02-07", "09-01");
    const middleStudents = local.grades.flatMap(
      (grade) =>
        studentsByPlace(api, grade, startYear, () => undefined).get(town) ?? [],
    );
    const localRow = rows().find(
      (r) => r.honor === local.key && r.placeId === town,
    );
    if (!middleStudents.length) {
      expect(localRow).toBeUndefined();
    } else {
      expect(localRow, "the town's bee crowned a winner").toBeDefined();
      expect(localRow!.id).toBe(`${local.key}:${town}:2025-02-07`);
      expect(localRow!.tier).toBe("local");
      expect(localRow!.count).toBe(1);
      expect(localRow!.expected).toBe(1);
      expect(localRow!.owedBefore).toBeUndefined();
      // Named only when a full student won; a counted winner is only counted.
      expect(localRow!.personIds.length).toBeLessThanOrEqual(1);
      const fullMiddle = new Set(
        middleStudents.filter((s) => s.full).map((s) => s.id),
      );
      for (const id of localRow!.personIds)
        expect(fullMiddle.has(id)).toBe(true);
      const localEvent = core.durableLog.get(localRow!.eventId as never);
      expect(localEvent!.kind).toBe(SCHOOL_HONOR_EVENT);
      expect(localEvent!.facts).toMatchObject({
        honor: local.key,
        tier: "local",
        count: "1",
        record: localRow!.id,
      });
      const localWire = api
        .moduleState(PRESS_MODULE_ID)
        .table("wire")
        .get(localRow!.eventId) as unknown as { level: string } | undefined;
      expect(localWire, "wireItem accepts the local bee").toBeDefined();
      expect(localWire!.level).toBe("town");
      // The bee keeps no carry: it needs no rate.
      expect(carry.get(`honor:${local.key}:${town}`)).toBeUndefined();
    }

    // The regional bee, March 1: its field is the champions the local bees
    // crowned this school year, and each county crowns its highest-ranked.
    advanceCore(core, makeIsoDate("2025-03-02"));
    const spelling = HONORS.find((h) => h.key === "spelling-bee-regional")!;
    const champions = new Set(
      rows()
        .filter((r) => r.honor === local.key && r.startYear === startYear)
        .flatMap((r) => r.crownedIds),
    );
    const regionalRows = rows().filter((r) => r.honor === spelling.key);
    if (localRow) expect(localRow.crownedIds).toHaveLength(1);
    // Every regional winner was a local champion, one a county at most.
    const byRegion = new Map<string, number>();
    for (const r of regionalRows) {
      expect(r.date).toBe("2025-03-01");
      expect(r.owedBefore).toBeUndefined();
      for (const id of r.crownedIds) expect(champions.has(id)).toBe(true);
      expect(r.students).toBeGreaterThanOrEqual(r.count);
      byRegion.set(
        regionOf(r.placeId),
        (byRegion.get(regionOf(r.placeId)) ?? 0) + r.count,
      );
    }
    for (const n of byRegion.values()) expect(n).toBe(1);
    // A world whose bees crowned champions sends one of them on, and no
    // carry is kept: the regional reads no rate.
    if (champions.size) expect(regionalRows.length).toBeGreaterThan(0);
    expect(carry.get(`honor:${spelling.key}:${town}`)).toBeUndefined();

    // The signing day, December 3: seed the town owed a student's worth
    // from the years before (the world opens owing none: SG-SCHOOL-honors-no-history).
    advanceCore(core, makeIsoDate("2025-12-02"));
    const signing = HONORS.find((h) => h.key === "division-one-signing")!;
    const seniors =
      studentsByPlace(
        api,
        12,
        schoolStartYear("2025-12-03", "09-01"),
        () => undefined,
      ).get(town) ?? [];
    expect(rows().filter((r) => r.honor === signing.key)).toEqual([]);
    const owed = Math.max(0, ...seniors.map((s) => s.weight)) + 1;
    carry.put({ id: `honor:${signing.key}:${town}`, owed } as never);
    advanceCore(core, makeIsoDate("2025-12-03"));

    // How many of the world's seniors sign this year, each place's seniors on
    // their own pulls: near the NCAA's entering Division I class over the
    // public school seniors (NCAA 2022-23 probability table and NCES Digest
    // Table 203.10: 0.0094 to 0.0112 a senior a year across its own readings).
    // That level is checked only here. One drawn world's places ran 0.0044 to
    // 0.021 at the fitted strength (by their seniors' attendance and traits),
    // so a world is held to a band that wide around it.
    const signingCarries = (
      carry.rows() as unknown as {
        id: string;
        startYear?: number;
        students?: number;
        expected?: number;
      }[]
    ).filter(
      (r) => r.id.startsWith(`honor:${signing.key}:`) && r.startYear === 2025,
    );
    const seniorsCounted = signingCarries.reduce(
      (n, r) => n + (r.students ?? 0),
      0,
    );
    if (seniorsCounted > 0) {
      const share =
        signingCarries.reduce((n, r) => n + (r.expected ?? 0), 0) /
        seniorsCounted;
      expect(share, "signings a senior this year").toBeGreaterThan(0.0094 / 3);
      expect(share, "signings a senior this year").toBeLessThan(0.0112 * 2.7);
    }

    const row = rows().find(
      (r) => r.honor === signing.key && r.placeId === town,
    );
    if (!seniors.length) {
      // A town with no seniors this year honors no one.
      expect(row).toBeUndefined();
      return;
    }
    if (seniors.some((s) => !s.full))
      expect(
        row,
        "the town's counted seniors were owed a student's worth",
      ).toBeDefined();
    if (!row) return;
    expect(row.date).toBe("2025-12-03");
    expect(row.id).toBe(`${signing.key}:${town}:2025-12-03`);
    expect(row.count).toBeGreaterThan(0);
    // The carry seeded is spent on counted seniors, full ones signed on their own lines.
    const countedSigned = row.count - row.personIds.length;
    expect(row.owedBefore!).toBeGreaterThanOrEqual(owed);
    expect(row.owedBefore! - owed).toBeLessThanOrEqual(row.expected + 1e-9);
    expect(row.owedAfter).toBeCloseTo(row.owedBefore! - countedSigned, 9);
    expect(row.students).toBeCloseTo(
      seniors.reduce((n, s) => n + s.weight, 0),
      9,
    );
    // The carry now holds what is still owed.
    expect(
      (carry.get(`honor:${signing.key}:${town}`) as unknown as { owed: number })
        .owed,
    ).toBeCloseTo(row.owedAfter!, 12);
    // Only full people are named; the honored seniors are among the town's.
    const fullSeniors = new Set(seniors.filter((s) => s.full).map((s) => s.id));
    for (const id of row!.personIds) {
      expect(core.people.has(id as never)).toBe(true);
      expect(fullSeniors.has(id)).toBe(true);
    }
    // The public record the press reads.
    const event = core.durableLog.get(row!.eventId as never);
    expect(event, "a public record at a place the player sees").toBeDefined();
    expect(event!.kind).toBe(SCHOOL_HONOR_EVENT);
    expect(event!.publicRecord).toBe(true);
    expect(event!.personIds).toEqual(row!.personIds);
    expect(event!.facts).toMatchObject({
      honor: signing.key,
      tier: "division-one",
      count: `${row!.count}`,
      record: row!.id,
    });
    // The wire holds an item for it.
    const wire = api
      .moduleState(PRESS_MODULE_ID)
      .table("wire")
      .get(row!.eventId) as unknown as
      { kind: string; level: string; subjectIds: string[] } | undefined;
    expect(wire, "wireItem accepts the event").toBeDefined();
    expect(wire!.kind).toBe(SCHOOL_HONOR_EVENT);
    expect(wire!.level).toBe("town");
    expect(wire!.subjectIds).toEqual(row!.personIds);

    // Decided once: the next day adds nothing.
    const kept = rows().length;
    advanceCore(core, makeIsoDate("2025-12-04"));
    expect(rows()).toHaveLength(kept);
    expect(rows().find((r) => r.id === row!.id)).toEqual(row);
  }, 900_000);
});
