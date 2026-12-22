import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  allContests,
  atLargeGroup,
  checkEligibility,
  fileCandidacy,
  filingsInContest,
  filingsOfPerson,
  holdsAnotherSeatOnBody,
  playerFilingBar,
  racesOpenTo,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { allTerms, seatById } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";

// A person never holds two seats on one body (owner, Nov 27): a sitting
// member may file only for their own seat, for re-election; in an at-large
// race the seats up on one day are one race, so a member whose seat is in it
// stands in it. The test draws places until one has a body whose members sit
// on staggered seats (a contest of a seat that isn't the member's, on a day
// their seat isn't up), names every place it passed over, and fails by name
// when none has one.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 12;

it(`a sitting member is not offered, and cannot file for, another seat of their body (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `one-seat-per-body:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const contests = allContests(api);
    // A serving member (a town resident) of a body, and a contest of the same
    // office for a seat outside their own race.
    let found: {
      personId: string;
      theirs: ContestRow;
      other: ContestRow;
    } | null = null;
    for (const term of allTerms(api) as unknown as {
      status: string;
      personId: string | null;
      seatId: string;
      officeId: string;
    }[]) {
      if (term.status !== "serving" || !term.personId) continue;
      if (!api.state.people.has(term.personId)) continue;
      const own = contests.find(
        (c) =>
          c.seatId === term.seatId && !(c as { special?: boolean }).special,
      );
      const other = contests.find(
        (c) =>
          c.officeId === term.officeId &&
          !atLargeGroup(api, c).some((row) => row.seatId === term.seatId) &&
          c.seatId !== term.seatId &&
          (seatById(api, c.seatId) as unknown as { id: string } | undefined),
      );
      if (own && other) {
        found = { personId: term.personId, theirs: own, other };
        break;
      }
    }
    if (!found) {
      passedOver.push(
        `${where} (no member with a seat outside another contest's race)`,
      );
      continue;
    }
    const { personId, theirs, other } = found;
    // Their own seat's race: the same race, so no refusal.
    expect(holdsAnotherSeatOnBody(api, theirs, personId), where).toBe(false);
    expect(
      checkEligibility(api, personId, theirs.id).some(
        (c) => c.rule === "one-seat-per-body",
      ),
      where,
    ).toBe(false);
    // Another seat of the same body: refused by the clerk's rule and never
    // offered at the counter.
    expect(holdsAnotherSeatOnBody(api, other, personId), where).toBe(true);
    expect(
      checkEligibility(api, personId, other.id).find(
        (c) => c.rule === "one-seat-per-body",
      )?.met,
      where,
    ).toBe(false);
    expect(
      racesOpenTo(api, personId).some((c) => c.id === other.id),
      `${where}: ${other.id} is not offered`,
    ).toBe(false);
    process.stdout.write(
      `one-seat-per-body: ${where}; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place has a member with another seat of their body to file for (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 400_000);

// One person seeks one seat on a body, whoever they are (the player's own
// rule): whoever stands for one of its seats up on a day is refused the
// others. The world runs until such a race has closed, so its own candidates
// are held to it too.
it(`nobody stands for two seats of one body on one day (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `one-seat-filed:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const last = addDays(gameStartDate(), 700);
    // The first local body with two seats up on one day that its people can still file for.
    const race = allContests(api)
      .filter(
        (c) =>
          ["place", "town", "city", "county"].includes(c.level) &&
          c.filingOpens !== null &&
          c.filingOpens > core.date &&
          c.filingDeadline < last &&
          (seatById(api, c.seatId) as { coversTown?: boolean } | undefined)
            ?.coversTown !== false,
      )
      .map((c) =>
        allContests(api).filter(
          (o) =>
            o.officeId === c.officeId &&
            o.electionDate === c.electionDate &&
            o.filingOpens === c.filingOpens,
        ),
      )
      .filter((seats) => seats.length > 1)
      .sort((a, b) => a[0]!.filingOpens!.localeCompare(b[0]!.filingOpens!))[0];
    if (!race) {
      passedOver.push(
        `${where} (no local body with two seats still to file for)`,
      );
      continue;
    }
    advanceCore(core, makeIsoDate(race[0]!.filingOpens!));
    const [first, second] = race as [ContestRow, ContestRow];
    const free = (personId: string, contest: ContestRow) =>
      checkEligibility(api, personId, contest.id, null).every((c) => c.met);
    const person = [...core.people.values()].find(
      (p) =>
        p.alive &&
        p.id !== core.playerId &&
        !filingsOfPerson(api, p.id).length &&
        free(p.id, first) &&
        free(p.id, second),
    );
    if (!person) {
      passedOver.push(`${where} (no resident free to file for either seat)`);
      continue;
    }
    const file = (contest: ContestRow) =>
      fileCandidacy(api, {
        personId: person.id,
        contestId: contest.id,
        platform: [],
      });
    expect(file(first).status, where).not.toBe("refused");
    const again = file(second);
    expect(again.status, `${where}: ${second.id}`).toBe("refused");
    expect(
      again.status === "refused" && again.unmet.map((c) => c.rule),
      where,
    ).toContain("one-seat-per-body");
    // The player's counter and everyone else's clerk give one answer.
    const playerId = core.playerId;
    core.playerId = person.id;
    expect(
      playerFilingBar(api, second.id, [second.officeId.split(":").at(-1)!]),
      where,
    ).toBe("filed-elsewhere");
    core.playerId = playerId;
    advanceCore(core, addDays(makeIsoDate(first.filingDeadline), 2));
    // Everyone the world put up for the body that day stands once.
    const standing = new Map<string, string[]>();
    for (const contest of race)
      for (const row of filingsInContest(api, contest.id))
        if (row.status !== "withdrawn")
          standing.set(row.personId, [
            ...(standing.get(row.personId) ?? []),
            contest.id,
          ]);
    for (const [id, seats] of standing)
      expect(
        seats,
        `${where}: ${id} stands for ${seats.join(", ")}`,
      ).toHaveLength(1);
    process.stdout.write(
      `one seat filed for: ${where}, ${race.length} seats, ${standing.size} candidates; passed over ${passedOver.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place has a body with two seats to file for (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 1_200_000);
