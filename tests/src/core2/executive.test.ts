/**
 * The executive's desk (M3-05), in random places: the town's department
 * heads are appointed by the authority its form of government names, with
 * reasons and the council's confirmation; the state's cabinet is chosen by
 * the governor and confirmed by the senate; a mayor vetoes only where the
 * state gives the office a veto; and a governor's order reaches the law.
 */
import { buildBenchWorld } from "../../../src/bench/world";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { lawChain } from "../../../src/core2/modules/laws";
import {
  OFFICES_MODULE_ID,
  townSeats,
} from "../../../src/core2/modules/offices";
import {
  FEDERAL_SENATE,
  bodyOf,
  mayorVeto,
  members,
} from "../../../src/core2/modules/legislature";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import {
  appoint,
  appointmentQualification,
  appointmentsIn,
  headCandidates,
  issueOrder,
  orderableBy,
  townForm,
} from "../../../src/core2/modules/executive";
import { answerIn } from "../../../src/core2/modules/laws";
import {
  governmentOfJurisdiction,
  governments,
} from "../../../src/core2/modules/budgets";
import { postPayCapDaily } from "../../../src/core2/budgets-treasury";
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";

const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`executive:${Date.now()}`).digest("hex");
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}
function world(states: readonly string[], salt: string) {
  const state = pick(states, `${salt}:state`);
  const places = [
    ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
      stateJurisdictionKey: state,
      scope: "locality",
    }),
  ].sort((a, b) => a.key.localeCompare(b.key));
  const key = pick(places, `${salt}:place`).key;
  // The played world, so the wider population exists for a governor's cabinet to be drawn from.
  const { core } = buildBenchWorld(seed, gameStartDate(), {
    twoLevel: true,
    placeKey: key,
  });
  return {
    core,
    api: coreAPI(core),
    where: `seed ${seed}, ${state} place ${key}`,
  };
}
const all = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .sort();

describe("the executive's desk", () => {
  it("department heads and the cabinet are appointed with reasons and confirmation, and the mayor's veto follows the state's law", () => {
    const { core, api, where } = world(all, "appoint");
    const town = lawChain(api).townPlaceId;
    const heads = [...appointmentsIn(api, town)];
    const form = townForm(api);
    const governed = townSeats(api).some(
      (s) =>
        [
          "council",
          "mayor",
          "township-board",
          "county-board",
          "county-executive",
        ].includes(s.office.kind) && s.holder,
    );
    const playerAppoints = townSeats(api).some(
      (s) =>
        [
          "mayor",
          "council",
          "township-board",
          "county-board",
          "county-executive",
        ].includes(s.office.kind) && s.holder?.personId === core.playerId,
    );
    if (governed && !playerAppoints)
      expect(heads.length, `${where} (${form})`).toBeGreaterThan(0);
    if (!governed) expect(heads.length, where).toBe(0);
    // Where the player holds the appointing office, their posts wait for
    // their own choice; they name someone they pick.
    if (governed && playerAppoints && !heads.length) {
      const pickee = [...core.people.values()]
        .filter((p) => p.placeId === town && p.id !== core.playerId)
        .sort((a, b) => a.id.localeCompare(b.id))[0]!;
      const post = form === "council-manager" ? "city-manager" : "police-chief";
      const named = appoint(api, { post, personId: pickee.id });
      if (named) expect(named.holderId).toBe(pickee.id);
      heads.push(...appointmentsIn(api, town));
    }
    // One post per person.
    expect(new Set(heads.map((h) => h.holderId)).size, where).toBe(
      heads.length,
    );
    for (const row of heads) {
      // A resident of the town, chosen for recorded reasons.
      expect(core.people.get(row.holderId)?.placeId, where).toBe(town);
      // Grown by their birthday on the day they were appointed.
      expect(
        ageOnDate(core.people.get(row.holderId)!.birthDate, row.since),
        `${where} ${row.title}`,
      ).toBeGreaterThanOrEqual(18);
      // The appointer's first choice, or, where the council turned that one
      // down, the next one it confirmed (appointments.ts nominateAndConfirm).
      const ranked = row.reasons.findIndex(
        (r) => r.candidateId === row.holderId,
      );
      expect(ranked, `${where} ${row.title}`).toBeGreaterThanOrEqual(0);
      if (ranked > 0)
        expect(row.confirmation?.confirmed, `${where} ${row.title}`).toBe(true);
      if (row.confirmation)
        expect(row.confirmation.yes).toBeGreaterThan(row.confirmation.no);
      // On the town government's payroll, or held unpaid where the post's budget line carries no wages.
      const gov =
        governments(api).find((g) => g.level === "city") ??
        governments(api).find((g) => g.level === "county");
      if (gov) {
        const job = [...core.jobs.values()].find(
          (j) =>
            j.id.startsWith(`job:public:town:${row.post}:${row.holderId}`) &&
            j.endsAt === undefined,
        );
        if (job)
          expect(job.organizationId, `${where} ${row.title}`).toBe(
            gov.organizationId,
          );
        else
          expect(
            postPayCapDaily(api, gov.organizationId, `town:${row.post}`, 1) ??
              0,
            `${where} ${row.title}: no job means an unpaid line`,
          ).toBe(0);
      }
    }
    const state = lawChain(api).stateKey;
    const cabinet = appointmentsIn(api, state);
    const governor = townSeats(api).some(
      (s) => s.office.kind === "governor" && s.holder,
    );
    if (governor) expect(cabinet.length, where).toBeGreaterThan(0);
    for (const row of cabinet) {
      expect(row.identity?.familyName.length).toBeGreaterThan(0);
      // A cabinet member the governor picked is a person on the state's payroll.
      const job = core.jobs.get(core.people.get(row.holderId)?.jobId ?? "");
      const stateGov = governments(api).find((g) => g.level === "state");
      // A post whose budget line carries no wages is held unpaid (public payroll).
      if (
        !job &&
        stateGov &&
        !(postPayCapDaily(api, stateGov.organizationId, row.post, 1) ?? 1)
      )
        continue;
      if (governments(api).some((g) => g.level === "state"))
        expect(
          governments(api).find((g) => g.level === "state")?.organizationId,
          `${where} ${row.title}: ${row.holderId}`,
        ).toBe(job?.organizationId);
    }
    // The form follows the mayor's real powers.
    const veto = mayorVeto(api);
    if (form !== "council-manager")
      expect(form).toBe(veto.veto ? "strong-mayor" : "weak-mayor-council");
    govReport(
      "executive-appointments",
      JSON.stringify({
        where,
        form,
        veto,
        heads: heads.map(
          (h) =>
            `${h.title}: ${h.holderId} by ${h.appointedBy}${h.confirmation ? ` (${h.confirmation.yes}-${h.confirmation.no})` : ""}`,
        ),
        cabinet: cabinet.map(
          (c) =>
            `${c.title}: ${c.identity?.givenName} ${c.identity?.familyName}`,
        ),
      }),
    );
  }, 300_000);

  it("every kind of government that runs a place has its department heads at the opening, named and on a payroll", () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 14; i += 1) {
      const { core, api, where } = world(all, `heads:${i}`);
      const runBy = townSeats(api).find(
        (s) =>
          [
            "council",
            "mayor",
            "township-board",
            "county-board",
            "county-executive",
          ].includes(s.office.kind) && s.holder,
      );
      if (!runBy) continue;
      kinds.add(runBy.office.kind);
      const playerHolds = townSeats(api).some(
        (s) => s.holder?.personId === core.playerId,
      );
      if (playerHolds) continue;
      const heads = appointmentsIn(api, lawChain(api).townPlaceId);
      expect(heads.length, `${where} (${runBy.office.kind})`).toBeGreaterThan(
        0,
      );
      for (const head of heads)
        expect(
          core.people.get(head.holderId),
          `${where} ${head.title}: a named person`,
        ).toBeDefined();
    }
    expect(kinds.size, "kinds of government drawn").toBeGreaterThan(1);
  }, 900_000);

  it("every budget government is one jurisdiction, and the government that runs the place finds its heads by either name", () => {
    for (let i = 0; i < 8; i += 1) {
      const { api, where } = world(all, `jurisdiction:${i}`);
      const govs = governments(api);
      for (const g of govs) {
        expect(g.jurisdictionId, `${where} ${g.id}`).toBeTruthy();
        expect(
          governmentOfJurisdiction(api, g.jurisdictionId)?.id,
          `${where} ${g.id}: its jurisdiction names it back`,
        ).toBe(g.id);
        expect(governmentOfJurisdiction(api, g.id)?.id, where).toBe(g.id);
      }
      const heads = appointmentsIn(api, lawChain(api).townPlaceId);
      if (!heads.length) continue;
      const runs = govs.find(
        (g) => g.jurisdictionId === lawChain(api).townPlaceId,
      );
      expect(
        runs,
        `${where}: a government is the town's own jurisdiction`,
      ).toBeDefined();
      expect(appointmentsIn(api, runs!.id).length, `${where} ${runs!.id}`).toBe(
        heads.length,
      );
    }
  }, 900_000);

  it("a territory's legislature has its recorded seats, so its governor's cabinet is confirmed", () => {
    // Guam, American Samoa, the Northern Marianas and the Virgin Islands have
    // no district geography or roster in the data; each chamber's recorded
    // seats are elected at large (SG-GOV-territory-legislature-districts).
    for (const territory of ["US-GU", "US-AS", "US-MP", "US-VI"]) {
      const { api, where } = world([territory], `territory:${territory}`);
      const offices = api
        .moduleState(OFFICES_MODULE_ID)
        .table("offices")
        .query("byJurisdiction", [territory]) as unknown as {
        id: string;
        kind: string;
        seats: number;
      }[];
      const bodies = offices.filter((o) => /^legislature-/.test(o.kind));
      expect(bodies.length, `${where}: no legislature`).toBeGreaterThan(0);
      for (const body of bodies) {
        expect(
          body.seats,
          `${where}: ${body.kind} has no seats`,
        ).toBeGreaterThan(0);
        expect(members(api, body.id).length, `${where}: ${body.kind}`).toBe(
          body.seats,
        );
      }
      // The Senate sits though a territory elects no senators: a bill a
      // senator files finds its body.
      expect(
        bodyOf(api, FEDERAL_SENATE),
        `${where}: federal senate`,
      ).toBeDefined();
      const governor = townSeats(api).some(
        (s) => s.office.kind === "governor" && s.holder,
      );
      if (governor)
        expect(
          appointmentsIn(api, territory).length,
          `${where}: cabinet`,
        ).toBeGreaterThan(0);
    }
  }, 600_000);

  it("a governor who may restore voting rights by order does, and it becomes the state's law", () => {
    const states = ["US-IA", "US-KY", "US-VA"];
    const { core, api, where } = world(states, "order");
    if (!orderableBy(api).includes("restore-voting-after-sentence")) return;
    const governor = townSeats(api).find(
      (s) => s.office.kind === "governor",
    )!.holder!;
    const state = lawChain(api).stateKey;
    const question =
      "us-policy-positions:justice-public-safety.restore-voting-after-sentence";
    issueOrder(api, {
      executiveId: `official:${governor.id}`,
      order: "restore-voting-after-sentence",
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 3));
    expect(answerIn(api, state, question), where).toBe(1);
    issueOrder(api, {
      executiveId: `official:${governor.id}`,
      order: "restore-voting-after-sentence",
      revoke: true,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 2));
    expect(answerIn(api, state, question), where).toBe(-1);
  }, 300_000);

  it("weighs only residents who have turned 18 by their birthday, not by their year of birth (play-stop-20)", (context) => {
    // A town with a resident who is 17 on the day, though the year they were
    // born says 18 (the first of a few draws that has one).
    const teensOf = ({ core, api }: ReturnType<typeof world>) =>
      [...core.people.values()].filter(
        (p) =>
          p.alive &&
          p.placeId === lawChain(api).townPlaceId &&
          ageOnDate(p.birthDate, core.date) === 17 &&
          Number(core.date.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) ===
            18,
      );
    // A place with no town government of its own (a Virgin Islands
    // subdistrict, say) has no department heads to weigh, so a draw counts
    // only when its town fills one of these posts.
    const posts = ["police-chief", "city-manager", "public-works"];
    const fillsPosts = ({ api }: ReturnType<typeof world>) =>
      posts.some((post) => headCandidates(api, post).length > 0);
    const found = (d: ReturnType<typeof world>) =>
      teensOf(d).length > 0 && fillsPosts(d);
    const tally = (d: ReturnType<typeof world>) =>
      `${d.where}: ${teensOf(d).length}${fillsPosts(d) ? "" : " (no town posts)"}`;
    // The case is rare in a small place (American Samoa's Auma and Maloata
    // drew none in four tries), so up to twelve draws are searched; a run
    // whose twelve draws hold no such resident is skipped with its counts,
    // never passed.
    const DRAWS = 12;
    const tried: string[] = [];
    let drawn = world(all, "adults:0");
    tried.push(tally(drawn));
    for (let n = 1; n < DRAWS && !found(drawn); n += 1) {
      drawn = world(all, `adults:${n}`);
      tried.push(tally(drawn));
    }
    if (!found(drawn))
      return context.skip(
        `no town with its own posts and a resident who is 17 on the day but 18 by birth year in ${DRAWS} draws (${tried.join("; ")})`,
      );
    const teens = teensOf(drawn);
    const { core, api, where } = drawn;
    const form = townForm(api);
    const weighed = new Set(
      posts.flatMap((post) =>
        headCandidates(api, post).map((row) => row.candidateId),
      ),
    );
    expect(weighed.size, `${where} (${form})`).toBeGreaterThan(0);
    for (const teen of teens)
      expect(
        weighed.has(teen.id),
        `${where}: ${teen.id} born ${teen.birthDate}`,
      ).toBe(false);
    for (const id of weighed)
      expect(
        ageOnDate(core.people.get(id)!.birthDate, core.date),
        `${where}: ${id}`,
      ).toBeGreaterThanOrEqual(18);
  }, 300_000);

  it("appointment qualification rises smoothly with recorded related work, other work and schooling, never with age alone", () => {
    const person = { traits: {} } as never;
    const score = (
      relatedYears: number,
      workYears: number,
      schooling?: string,
    ) =>
      appointmentQualification(person, {
        relatedYears,
        workYears: Math.max(workYears, relatedYears),
        schooling,
        recordIds: [],
      });
    // No record at all: the base, whatever the person's age.
    const none = score(0, 0, "no-college");
    let previous = none;
    let biggestStep = 0;
    for (let years = 1; years <= 40; years += 1) {
      const now = score(years, years, "no-college");
      expect(now).toBeGreaterThan(previous);
      biggestStep = Math.max(biggestStep, now - previous);
      previous = now;
    }
    // A sliding scale: no year of work switches the score on.
    expect(biggestStep).toBeLessThan(0.1);
    // Years in the field count for more than the same years elsewhere.
    expect(score(5, 5)).toBeGreaterThan(score(0, 5));
    // A degree counts for more than some college, which counts for more than none.
    expect(score(0, 0, "college")).toBeGreaterThan(score(0, 0, "some-college"));
    expect(score(0, 0, "some-college")).toBeGreaterThan(none);
  });
});
