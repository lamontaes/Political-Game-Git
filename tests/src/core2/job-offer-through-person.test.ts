/** The current job offer keeps the person, position and wage and can be accepted once. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { applyChosenPerson } from "../../../src/bench/creator";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  JOB_OFFERED_EVENT,
  JOBS_MODULE_ID,
  layOff,
  type JobOfferRow,
} from "../../../src/core2/modules/jobs";
import { earliestModuleStopsV1 } from "../../../src/core2/player-stops-v1";
import { jobOffersView, answerJobOfferAs } from "../../../src/bench/openings";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

it("an employer's offer reaches the player through a person who works there, and accepting it hires them once", () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "job-offer-through-person");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core, director } = world;
    const me = world.playerId! as PersonId;
    // A grown player, as the creator makes one.
    applyChosenPerson(core, me, {
      givenName: "Pat",
      familyName: core.people.get(me)!.familyName,
      gender: "female",
      birthYear: 1985,
      birthMonth: 6,
      birthDay: 1,
    });
    const api = coreAPI(core);
    director.watch(core, me);
    // Out of work by the jobs engine's own path: the business lets them go.
    let tries = 0;
    while (core.people.get(me)!.jobId && tries < 14) {
      const job = core.jobs.get(core.people.get(me)!.jobId!)!;
      layOff(api, job.organizationId, [job], 1, {});
      if (core.people.get(me)!.jobId)
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      tries += 1;
    }
    if (core.people.get(me)!.jobId) {
      tried.push(`${where}: the player could not be let go`);
      continue;
    }
    const loggedOffer = () =>
      [...core.durableLog.values()].find(
        (row) => row.kind === JOB_OFFERED_EVENT && row.personIds.includes(me),
      );
    for (let week = 0; week < 26 && !loggedOffer(); week += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const event = loggedOffer();
    if (!event) {
      tried.push(`${where}: no employer picked the player in 26 weeks`);
      continue;
    }
    const facts = event.facts!;
    const offeredBy = String(facts.offeredBy) as PersonId;
    const offerId = String(facts.offerId);
    const org = String(facts.organizationId);
    process.stdout.write(
      `job-offer-through-person: ${where}: ${event.id} by ${offeredBy} at ${org} (${offerId})\n`,
    );
    // The offer is made by a full, living person who works at that employer.
    const maker = core.people.get(offeredBy)!;
    expect(maker?.alive, where).toBe(true);
    expect(offeredBy, where).not.toBe(me);
    expect(event.personIds, where).toEqual([me, offeredBy]);
    const makerJob = maker.jobId ? core.jobs.get(maker.jobId) : undefined;
    expect(makerJob?.organizationId, `${where}: ${offeredBy}'s employer`).toBe(
      org,
    );
    const jobs = api.moduleState(JOBS_MODULE_ID);
    const row = jobs.table("offers").get(offerId) as unknown as JobOfferRow;
    expect(row.offeredBy, where).toBe(offeredBy);
    expect(row.status, where).toBe("pending");
    // No clock stop: the offer is the scene's alone.
    expect(
      earliestModuleStopsV1(core, {
        controlledPersonId: me,
        from: { date: core.date, minuteOfDay: 0 },
        through: { date: addDays(makeIsoDate(core.date), 60), minuteOfDay: 0 },
      }).filter((stop) => stop.moduleId === JOBS_MODULE_ID),
      `${where}: no jobs-module player stop`,
    ).toEqual([]);
    // The director's schedule for the player stages it as a call from that person.
    const book = director.ledger.people.get(me)!;
    const entry = book.schedule.find((item) =>
      item.bindings.some(
        (binding) =>
          binding.typeKey === "job-offer" &&
          binding.roles.some((role) => role.personIds.includes(offeredBy)),
      ),
    );
    expect(
      entry,
      `${where}: a job-offer scene naming ${offeredBy}`,
    ).toBeTruthy();
    process.stdout.write(
      `job-offer-through-person: scheduled ${entry!.momentId}\n`,
    );
    const offers = jobOffersView(core, me).filter((o) => o.offerId === offerId);
    expect(offers, where).toHaveLength(1);
    expect(offers[0], where).toMatchObject({
      title: facts.title,
      hourlyMinor: Number(facts.hourlyMinor),
      from: { personId: offeredBy },
      deadline: row.deadline,
    });
    expect(answerJobOfferAs(core, me, offerId, true), where).toEqual({
      hired: true,
    });
    expect(() => answerJobOfferAs(core, me, offerId, true)).toThrow(
      "That offer is not open.",
    );
    const hired = core.jobs.get(core.people.get(me)!.jobId ?? "");
    expect(hired?.organizationId, `${where}: hired by ${org}`).toBe(org);
    expect(
      (jobs.table("offers").get(offerId) as unknown as JobOfferRow).status,
    ).toBe("accepted");
    process.stdout.write(
      `job-offer-through-person: ${offerId} -> job ${hired!.id} at ${org}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place made the jobless player an offer (seed ${seed}): ${tried.join("; ")}`,
  );
}, 3_600_000);
