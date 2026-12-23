/**
 * A job advertised before a higher minimum wage starts is filled at the new
 * wage (played Dec 23: a cashier's job posted on March 1 for less than the
 * $15 wage of March 20 was filled in May at its old pay). A town's own wage, a
 * state's and the nation's, each in a drawn place, passed and signed.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { DevMode } from "../../../src/bench/dev-mode";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  acceptJobOffer,
  JOBS_MODULE_ID,
  type JobOfferRow,
  type PositionRow,
} from "../../../src/core2/modules/jobs";
import { lawInForce } from "../../../src/core2/modules/laws";
import {
  draftBill,
  FEDERAL_HOUSE,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { coreAPI } from "../../../src/core2/state";
import type { CoreAPI, CoreState } from "../../../src/core2/types";
import { minimumWageExempt } from "../../../src/core2/wage-floor";

const seed =
  process.env.POSTED_JOBS_SEED ??
  process.env.GOLDEN_PATH_SEED ??
  randomBytes(8).toString("hex");
const DRAWS = 12;
/** Days an opening is given to appear, and then to be filled. */
const DAYS = 120;
const RAISE = 100;

const BODIES: Readonly<Record<string, (api: CoreAPI) => string | undefined>> = {
  "town's": (api) =>
    townSeats(api).find(
      ({ office }) =>
        office.level === "city" && members(api, office.id).length > 2,
    )?.office.id,
  "state's": (api) =>
    townSeats(api).find(({ office }) => office.kind.startsWith("legislature-"))
      ?.office.id,
  "nation's": () => FEDERAL_HOUSE,
};

const inTown = (core: CoreState, organizationId: string) => {
  const employer = core.organizations.get(organizationId)!;
  const town = core.visiblePlaceIds;
  return !town.size || town.has(employer.placeId);
};

const openings = (core: CoreState, api: CoreAPI) =>
  (
    api
      .moduleState(JOBS_MODULE_ID)
      .table("positions")
      .query("byStatus", ["open"]) as unknown as PositionRow[]
  ).filter(
    (row) =>
      inTown(core, row.organizationId) &&
      !minimumWageExempt(core, row.templateJobId, row.organizationId),
  );

/** Every job held in town the wage reaches, full or counted. */
const jobsHeld = (core: CoreState) =>
  [
    ...core.jobs.values(),
    ...(residentsRuntime(core)?.jobs.values() ?? []),
  ].filter(
    (job) =>
      !job.endsAt &&
      job.hourlyMinor !== undefined &&
      inTown(core, job.organizationId) &&
      !minimumWageExempt(core, job.id, job.organizationId),
  );

describe(`a job posted before a wage starts is filled at it (seed ${seed})`, () => {
  it.each(Object.keys(BODIES))(
    "%s wage",
    (kind) => {
      setBookkeeping(false);
      const tried: string[] = [];
      for (let i = 0; i < DRAWS; i += 1) {
        const place = drawPlace(`${seed}:${i}`, `posted-jobs:${kind}`);
        const where = `${kind}, ${place.name} (${place.key}), seed ${place.seed}`;
        const world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const { core } = world;
        const api = coreAPI(core);
        const body = BODIES[kind]!(api);
        if (!body) {
          tried.push(`${where}: no such body`);
          continue;
        }
        const next = () =>
          advanceCore(core, addDays(makeIsoDate(core.date), 1));
        for (let day = 0; day < DAYS && !openings(core, api).length; day += 1)
          next();
        const low = openings(core, api).sort(
          (a, b) => a.hourlyMinor - b.hourlyMinor,
        )[0];
        if (!low) {
          tried.push(`${where}: nobody is hiring`);
          continue;
        }
        const wage =
          Math.max(
            low.hourlyMinor,
            lawInForce(api, "minimum-wage").value ?? 0,
          ) + RAISE;
        const effectiveDate = addDays(makeIsoDate(core.date), 2);
        const draft = draftBill(api, {
          bodyOfficeId: body,
          sponsorId: memberKey(members(api, body)[0]!),
          provisions: [
            {
              kind: "law-amount",
              series: "minimum-wage",
              value: wage,
              unit: "minor/hour",
              effectiveDate,
            },
          ],
        });
        if (draft.status === "blocked") {
          tried.push(`${where}: may not set a wage`);
          continue;
        }
        const player = new BenchPlayer(core, world.director);
        const { bill } = new DevMode(
          core,
          world.director,
          player,
          world.placeId,
        ).decideAt(draft.id, 1000, { sign: true, chairHears: true });
        next();
        const posted = openings(core, api).filter(
          (row) => row.hourlyMinor < wage,
        );
        while (core.date <= effectiveDate) next();
        if (lawInForce(api, "minimum-wage").value !== wage || !posted.length) {
          tried.push(`${where}: ${bill.status}, ${posted.length} posted under`);
          continue;
        }
        expect(
          openings(core, api)
            .filter((row) => row.hourlyMinor < wage)
            .map((row) => row.id),
          `${where}: advertised under ${wage} once it is the law`,
        ).toEqual([]);

        const positions = api.moduleState(JOBS_MODULE_ID).table("positions");
        const filled = () =>
          posted.find(({ id }) => {
            const row = positions.get(id) as unknown as PositionRow | undefined;
            return row?.status === "filled";
          });
        for (let day = 0; day < DAYS && !filled(); day += 1) next();
        const was = filled();
        if (!was) {
          tried.push(`${where}: none of ${posted.length} was filled`);
          continue;
        }
        expect(
          jobsHeld(core)
            .filter((job) => job.hourlyMinor! < wage)
            .map((job) => `${job.id} at ${job.hourlyMinor}`),
          `${where}: paid under ${wage} on ${core.date}`,
        ).toEqual([]);
        const now = positions.get(was.id) as unknown as PositionRow;
        process.stdout.write(
          `posted-jobs: ${where}: ${was.title} at ${core.organizations.get(was.organizationId)!.name}, posted ${was.openedAt} at ${was.hourlyMinor}, wage ${wage} from ${effectiveDate}, filled by ${core.date} at ${now.hourlyMinor}\n`,
        );
        return;
      }
      throw new Error(`no drawn place filled such a job: ${tried.join("; ")}`);
    },
    900_000,
  );

  it("an offer the player hasn't answered goes up to it", () => {
    setBookkeeping(false);
    const tried: string[] = [];
    for (let i = 0; i < DRAWS; i += 1) {
      const place = drawPlace(`${seed}:${i}`, "posted-jobs:offer");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const build = () =>
        buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      const step = (core: CoreState) =>
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      // Who the town's employers pick, found by playing it once: the same person is offered the job when played.
      const first = build().core;
      const residents = new Set<string>(first.people.keys());
      const hired = () =>
        (
          coreAPI(first)
            .moduleState(JOBS_MODULE_ID)
            .table("positions")
            .rows() as unknown as PositionRow[]
        ).find(
          (row) =>
            row.status === "filled" &&
            residents.has(row.filledBy ?? "") &&
            inTown(first, row.organizationId) &&
            !minimumWageExempt(first, row.templateJobId, row.organizationId),
        );
      for (let day = 0; day < DAYS && !hired(); day += 1) step(first);
      const person = hired()?.filledBy;
      if (!person) {
        tried.push(`${where}: nobody it keeps in full was hired`);
        continue;
      }
      const world = build();
      const { core } = world;
      const api = coreAPI(core);
      const player = new BenchPlayer(core, world.director);
      player.select(person);
      const offers = api.moduleState(JOBS_MODULE_ID).table("offers");
      const pending = () =>
        (offers.rows() as unknown as JobOfferRow[]).find(
          (row) => row.personId === person && row.status === "pending",
        );
      for (let day = 0; day < DAYS && !pending(); day += 1) step(core);
      const offer = pending();
      const body = BODIES["town's"]!(api) ?? BODIES["state's"]!(api);
      if (!offer || !body) {
        tried.push(`${where}: ${offer ? "no such body" : "no offer came"}`);
        continue;
      }
      const wage =
        Math.max(
          offer.hourlyMinor,
          lawInForce(api, "minimum-wage").value ?? 0,
        ) + RAISE;
      const effectiveDate = addDays(makeIsoDate(core.date), 2);
      const draft = draftBill(api, {
        bodyOfficeId: body,
        sponsorId: memberKey(members(api, body)[0]!),
        provisions: [
          {
            kind: "law-amount",
            series: "minimum-wage",
            value: wage,
            unit: "minor/hour",
            effectiveDate,
          },
        ],
      });
      if (draft.status === "blocked") {
        tried.push(`${where}: may not set a wage`);
        continue;
      }
      new DevMode(core, world.director, player, world.placeId).decideAt(
        draft.id,
        1000,
        { sign: true, chairHears: true },
      );
      while (core.date <= effectiveDate) step(core);
      const now = offers.get(offer.id) as unknown as JobOfferRow;
      if (
        now.status !== "pending" ||
        lawInForce(api, "minimum-wage").value !== wage
      ) {
        tried.push(`${where}: the offer is ${now.status}`);
        continue;
      }
      expect(now.hourlyMinor, where).toBe(wage);
      expect(acceptJobOffer(api, offer.id), where).toBe(true);
      const job = core.jobs.get(core.people.get(person as never)!.jobId!)!;
      expect(job.hourlyMinor, where).toBeGreaterThanOrEqual(wage);
      process.stdout.write(
        `posted-jobs: offer, ${where}: ${offer.title}, offered at ${offer.hourlyMinor}, wage ${wage} from ${effectiveDate}, taken at ${job.hourlyMinor}\n`,
      );
      return;
    }
    throw new Error(`no drawn place had such an offer: ${tried.join("; ")}`);
  }, 900_000);
});
