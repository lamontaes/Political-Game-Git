/**
 * A veto beaten at a later meeting makes the law, as one beaten the same day does. The player sits
 * in the body, so the override waits for them; the wait runs out on the body's own calendar, the
 * vote is held, and the section takes effect on its day: pay moves where the place may set a wage,
 * a rule is in force where it may not. Played in a town council, a state legislature and Congress,
 * each in a place drawn at random (OVERRIDE_LAW_SEED repeats a run).
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { chooseOverrideVote } from "../../../src/bench/bill-stage";
import { billPaper } from "../../../src/bench/legislature";
import { DevMode } from "../../../src/bench/dev-mode";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  campaignParameter,
  PLATFORM_QUESTIONS,
} from "../../../src/core2/campaign-data";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { lawInForce, yesLevels } from "../../../src/core2/modules/laws";
import { storedLawRowsOfSeries } from "../../../src/core2/modules/laws-reads";
import {
  billOf,
  castMemberVote,
  chambersOf,
  draftBill,
  executiveOf,
  floorCountOf,
  FEDERAL_HOUSE,
  mayorVeto,
  memberKey,
  members,
  overridePending,
  type BillRow,
  type Provision,
} from "../../../src/core2/modules/legislature";
import { townSeats, vacateSeat } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import { minimumWageExempt } from "../../../src/core2/wage-floor";
import { voteStandFacts } from "../../../src/director/vote-stand-facts";
import { playDays } from "../../support/office-play";

const seed =
  process.env.OVERRIDE_LAW_SEED ||
  process.env.GOLDEN_PATH_SEED ||
  randomBytes(8).toString("hex");

type Api = ReturnType<typeof coreAPI>;

/** The body of each kind whose bills go to an executive who can veto them. */
const BODIES: Readonly<Record<string, (api: Api) => string | undefined>> = {
  "town council": (api) =>
    mayorVeto(api).veto
      ? townSeats(api)
          .map((seat) => seat.office.id)
          .find((id) => {
            const { office, term } = (() => {
              try {
                return executiveOf(api, id);
              } catch {
                return { office: undefined, term: undefined };
              }
            })();
            return (
              office?.kind === "mayor" &&
              office.id !== id &&
              term !== undefined &&
              members(api, id).length > 2
            );
          })
      : undefined,
  "state legislature": (api) =>
    townSeats(api).find((seat) => seat.office.kind.startsWith("legislature-"))
      ?.office.id,
  Congress: () => FEDERAL_HOUSE,
};

/** One bill's raises: days after the first takes effect, and cents an hour more than it. */
const RAISES = [
  { days: 0, more: 0 },
  { days: 10, more: 60 },
  { days: 20, more: 125 },
];

/** The jobs in town the minimum wage reaches (as `raiseOne` reads them). */
const wageJobs = (core: CoreState) =>
  [...core.work.commitments.values()].filter((job) => {
    const town = core.visiblePlaceIds;
    const employer = core.organizations.get(job.organizationId)!;
    return (
      !job.endsAt &&
      !core.jobs.get(job.jobId)!.endsAt &&
      (!town.size || town.has(employer.placeId)) &&
      !minimumWageExempt(core, job.jobId, job.organizationId)
    );
  });

describe(`a veto beaten at a later meeting is law (seed ${seed})`, () => {
  it.each(Object.keys(BODIES))(
    "%s",
    (kind) => {
      // As the shipped game runs (office-play.ts `playAs`).
      setBookkeeping(false);
      const tried: string[] = [];
      for (let i = 0; i < 12; i += 1) {
        const place = drawPlace(`${seed}:${i}`, `override-is-law:${kind}`);
        const where = `${kind}, ${place.name} (${place.key}), seed ${place.seed}`;
        const world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const { core } = world;
        const api = coreAPI(core);
        const body = BODIES[kind]!(api);
        const roster = body ? members(api, body) : [];
        const executive = body ? executiveOf(api, body).term : undefined;
        const seats = roster
          .map((term) => memberKey(term))
          .filter((key) => !executive || key !== memberKey(executive));
        if (!body || !executive || seats.length < 2) {
          tried.push(`${where}: no body with an executive who can veto`);
          continue;
        }
        const vetoer = memberKey(executive);
        const [sponsor, me] = seats as [string, string];
        const player = new BenchPlayer(core, world.director);
        player.select(me);
        const nextDay = () =>
          playDays({ core, player, personId: me, where }, 1);
        // Control binds when the clock next moves.
        nextDay();

        // The section names a day soon after the wait runs out, so the wait and the law are both seen.
        const window = campaignParameter("overrideWindowDays");
        const effectiveDate = addDays(makeIsoDate(core.date), window + 3);
        // A dollar over the lowest pay in town, so the law reaches somebody.
        const lowest = Math.min(
          ...wageJobs(core).map(({ hourlyMinor }) => hourlyMinor),
        );
        if (!Number.isFinite(lowest)) {
          tried.push(`${where}: nobody the wage reaches`);
          continue;
        }
        const floor =
          Math.max(lowest, lawInForce(api, "minimum-wage").value ?? 0) + 100;
        // A wage that goes up three times, each on its own day; else one question.
        const drafts: Provision[][] = [
          RAISES.map(({ days, more }) => ({
            kind: "law-amount",
            series: "minimum-wage",
            value: floor + more,
            unit: "minor/hour",
            effectiveDate: addDays(makeIsoDate(effectiveDate), days),
          })),
          ...PLATFORM_QUESTIONS.filter(
            (question) => !yesLevels(api, question).length,
          ).map((question): Provision[] => [
            { kind: "policy-question", question, value: 1, effectiveDate },
          ]),
        ];
        const dev = new DevMode(core, world.director, player, world.placeId);
        let bill: BillRow | undefined;
        for (const provisions of drafts) {
          const draft = draftBill(api, {
            bodyOfficeId: body,
            sponsorId: sponsor,
            provisions,
          });
          if (draft.status === "blocked") continue;
          const { bill: held } = dev.decideAt(draft.id, 1000, {
            sign: false,
            chairHears: true,
          });
          if (held.status !== "vetoed") {
            tried.push(`${where}: ${held.status}`);
            continue;
          }
          bill = held;
          break;
        }
        if (!bill) {
          tried.push(`${where}: nothing it may pass was vetoed`);
          continue;
        }
        const section = bill.provisions[0]!;
        const vetoedOn = core.date;
        // How widely each chamber passed it, before anybody votes on the veto.
        const margin = Math.min(
          ...chambersOf(api, bill).map((chamber) => {
            const { yes, no } = floorCountOf(api, bill!.id, chamber)!;
            return (yes - no) / members(api, chamber).length;
          }),
        );
        expect(overridePending(api, bill.id), `${where}: it waits`).toBe(true);
        for (const chamber of chambersOf(api, bill))
          for (const term of members(api, chamber))
            if (memberKey(term) !== me)
              castMemberVote(api, bill.id, memberKey(term), "yes", true);
        chooseOverrideVote(core, bill.id, "yes", me);
        // What a scene about the vote may say of it: never that it passed while the veto stands.
        const said = () => {
          const facts: Parameters<typeof voteStandFacts>[1] = {};
          voteStandFacts(core, facts, bill!.id, me, bill!.id);
          return Object.keys(facts).filter((key) => key.startsWith("bill-"));
        };
        expect(said(), `${where}: while the veto stands`).toEqual([]);
        // A governor who leaves before the vote is still the one who vetoed it.
        if (kind === "state legislature")
          vacateSeat(api, executive.seatId, "resigned");

        const wage = section.series === "minimum-wage";
        const series = section.series ?? section.question!;
        const rows = () =>
          storedLawRowsOfSeries(api, series)
            .filter((row) => row.terms?.enactedByBill === bill!.id)
            .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
        expect(rows(), `${where}: no law while it waits`).toEqual([]);
        while (overridePending(api, bill.id)) nextDay();
        expect(billOf(api, bill.id).status, where).toBe("overridden");
        expect(said(), `${where}: once it is law`).toEqual(["bill-passed"]);
        // The bill's page dates it by the vote, not by the veto.
        const beatenOn = billPaper(core, bill.id).decision!.decidedOn!;
        expect(beatenOn, where).toBe(addDays(makeIsoDate(vetoedOn), window));

        const laws = rows();
        expect(
          laws.map((law) => [law.effectiveDate, law.value]),
          `${where}: the beaten veto wrote the law, every section of it`,
        ).toEqual(bill.provisions.map((p) => [p.effectiveDate, p.value]));
        for (const law of laws)
          expect(law.terms, where).toMatchObject({
            decidedBy: vetoer,
            decision: "overridden",
            margin,
          });

        let raised = "";
        for (const law of laws) {
          const day = law.effectiveDate;
          while (core.date < addDays(makeIsoDate(day), -1)) nextDay();
          if (!wage) {
            while (core.date <= day) nextDay();
            expect(
              yesLevels(api, series).map((level) => level.lawId),
              `${where}: ${series} is in force`,
            ).toContain(law.id);
            continue;
          }
          // The day before, it isn't the wage yet, and somebody is paid under it.
          const value = law.value!;
          expect(
            // A place with no minimum wage yet has none in force.
            lawInForce(api, series).value ?? 0,
            `${where}: before ${day}`,
          ).toBeLessThan(value);
          const before = wageJobs(core)
            .filter(({ hourlyMinor }) => hourlyMinor < value)
            .map(({ id, hourlyMinor }) => ({ id, hourlyMinor }));
          expect(before.length, `${where}: paid under it`).toBeGreaterThan(0);
          while (core.date <= day) nextDay();
          expect(lawInForce(api, series).value, `${where}: ${day}`).toBe(value);
          // Whoever still holds one of those jobs is paid the new wage now.
          const held = before.filter(
            ({ id }) =>
              !core.jobs.get(core.work.commitments.get(id)!.jobId)?.endsAt,
          );
          expect(held.length, `${where}: still at work`).toBeGreaterThan(0);
          for (const { id } of held)
            expect(
              core.work.commitments.get(id)!.hourlyMinor,
              `${where}: ${id} on ${day}`,
            ).toBeGreaterThanOrEqual(value);
          const { id, hourlyMinor } = held[0]!;
          const now = core.work.commitments.get(id)!;
          const person = core.people.get(now.personId)!;
          raised += `; ${day}: ${person.givenName} ${person.familyName} ${hourlyMinor} to ${now.hourlyMinor} cents an hour, ${held.length} in all`;
        }
        process.stdout.write(
          `override-is-law: ${where}: ${bill.number} (${series}) vetoed ${vetoedOn}, beaten ${beatenOn}, in force from ${effectiveDate}${raised}\n`,
        );
        return;
      }
      throw new Error(
        `no drawn place vetoed a bill (seed ${seed}): ${tried.join("; ")}`,
      );
    },
    900_000,
  );
});
