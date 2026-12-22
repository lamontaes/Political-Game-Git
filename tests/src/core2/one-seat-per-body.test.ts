import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  chooseAtCounter,
  openBenchFilingVisit,
} from "../../../src/bench/filing";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  allContests,
  atLargeGroup,
  checkEligibility,
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  filingsInContest,
  filingOfficeFor,
  filingsOfPerson,
  holdsAnotherSeatOnBody,
  playerContests,
  playerFilingBar,
  racesOpenTo,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { candidateChoices } from "../../../src/core2/modules/officials";
import { allTerms, seatById } from "../../../src/core2/modules/offices";
import { placeStateKey } from "../../../src/core2/place-map";
import { oneOfficeRule } from "../../../src/core2/elections-reads";
import {
  partisanBallot,
  stateOffices,
  type OfficeWithSeats,
  type SeatInput,
} from "../../../src/core2/offices-state";
import { partySide } from "../../../src/core2/party-sides";
import { partyFieldsNominee } from "../../../src/core2/modules/candidacy";
import { partiesHere } from "../../../src/core2/modules/parties";
import {
  contestRightShare,
  fileStandingCandidates,
} from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

// A person never holds two seats on one body (the CTO's rule): a sitting
// member may file only for their own seat, for re-election; in an at-large
// race the seats up on one day are one race, so a member whose seat is in it
// stands in it. The test draws places until one has a body whose members sit
// on staggered seats (a contest of a seat that isn't the member's, on a day
// their seat isn't up), names every place it passed over, and fails by name
// when none has one.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 12;

/** Whether an office elects two of these seats together, from the same voters. */
const twoTogether = (
  { seats }: OfficeWithSeats,
  counts: (seat: SeatInput) => boolean,
) => {
  const races = seats
    .filter(counts)
    .map((s) => `${s.district}|${s.electionYear}`);
  return new Set(races).size < races.length;
};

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

// "I should only be able to run for one council seat." (owner, Nov 1); the CTO
// holds every other candidate to it: whoever stands for one of a body's seats
// up on a day is refused the others. The world runs until such a race has
// closed, so its own candidates are held to it too. Drawn only from places
// whose law lets one person stand for two offices on a ballot, so this rule
// alone is what refuses the second filing.
it(`nobody stands for two seats of one body on one day (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `one-seat-filed:${attempt}`, (key) => {
      const stateKey = placeStateKey(key);
      return !!stateKey && oneOfficeRule(stateKey).rule === "allowed";
    });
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
    ).toEqual(["one-race-per-body"]);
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

// The same at a state's counter: a district that elects two members to one
// chamber. A person who has filed for the first seat finds the second at the
// counter, and the clerk says why she can't take it. Drawn only from places
// whose own district elects two together and whose law lets one person stand
// for two offices on a ballot, so this rule alone is the reason.
it(`whoever files for one of their state district's seats is told why not the other (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `one-seat-district:${attempt}`, (key) => {
      const stateKey = placeStateKey(key);
      return (
        !!stateKey &&
        oneOfficeRule(stateKey).rule === "allowed" &&
        stateOffices(stateKey, key, gameStartDate()).some(
          (row) =>
            row.office.kind.startsWith("legislature") &&
            twoTogether(row, (seat) => seat.coversTown),
        )
      );
    });
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const race = allContests(api)
      .filter(
        (c) =>
          c.level === "state" &&
          c.district &&
          c.filingOpens !== null &&
          c.filingOpens > core.date &&
          (seatById(api, c.seatId) as { coversTown?: boolean } | undefined)
            ?.coversTown === true,
      )
      .map((c) => atLargeGroup(api, c))
      .find((seats) => seats.length > 1);
    if (!race) {
      passedOver.push(`${where} (no district race for two seats to come)`);
      continue;
    }
    const [first, second] = race as [ContestRow, ContestRow];
    advanceCore(core, makeIsoDate(first.filingOpens!));
    const offered = (personId: string) =>
      racesOpenTo(api, personId).map((c) => c.id);
    const person = [...core.people.values()].find(
      (p) =>
        p.alive &&
        !filingsOfPerson(api, p.id).length &&
        offered(p.id).includes(second.id) &&
        [first, second].every((c) =>
          checkEligibility(api, p.id, c.id, null).every((row) => row.met),
        ),
    );
    if (!person) {
      passedOver.push(`${where} (nobody free to file for either seat)`);
      continue;
    }
    expect(
      fileCandidacy(api, {
        personId: person.id,
        contestId: first.id,
        platform: [],
      }).status,
      where,
    ).not.toBe("refused");
    expect(
      checkEligibility(api, person.id, second.id, null)
        .filter((c) => !c.met)
        .map((c) => c.rule),
      `${where}: the clerk's answer for ${second.id}`,
    ).toEqual(["one-race-per-body"]);
    // As the player: their screens give the reason, no list of races they may
    // run in holds it, and at the counter it is still there to ask about. The
    // clerk says why she can't take it, and nothing is left to file.
    const playerId = core.playerId;
    core.playerId = person.id;
    expect(playerFilingBar(api, second.id), where).toBe("filed-elsewhere");
    expect(
      playerContests(api).map((c) => c.id),
      where,
    ).not.toContain(second.id);
    expect(
      offered(person.id),
      `${where}: ${second.id} is missing at the counter`,
    ).toContain(second.id);
    const counter = openBenchFilingVisit(
      core,
      person.id,
      filingOfficeFor(api, second.id).filedWith,
      10 * 60,
    );
    const before = counter.visit.lines.length;
    const after = chooseAtCounter(core, counter, `pick:${second.id}`);
    const why = after.visit.lines
      .slice(before)
      .filter((line) => line.speaker === "clerk")
      .at(-1);
    expect(why?.text, where).toMatch(/another seat|one seat/i);
    expect(
      after.visit.choices.map((choice) => choice.action.kind),
      where,
    ).toEqual(["done"]);
    core.playerId = playerId;
    process.stdout.write(
      `one seat of a district: ${where}, ${first.title} ${first.district}, ${race.length} seats, the clerk: ${why!.text}; passed over ${passedOver.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place has a state district with two seats to file for (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 400_000);

// A party with nobody filed puts someone up when filing closes. If the person
// it would choose first already stands for another of the body's seats, it
// chooses someone else: the seat is never left without its candidate. Drawn
// only from places whose state elects two seats of one partisan body together.
it(`a party whose first choice stands for another seat of the body puts someone else up (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `one-seat-nominee:${attempt}`, (key) => {
      const stateKey = placeStateKey(key);
      return (
        !!stateKey &&
        stateOffices(stateKey, key, gameStartDate()).some(
          (row) =>
            !row.office.districted &&
            !row.office.kind.startsWith("legislature") &&
            partisanBallot(stateKey, row.office.kind) &&
            twoTogether(row, () => true),
        )
      );
    });
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const statewide = allContests(api).filter(
      (c) =>
        (c.level === "state" || c.level === "federal") &&
        !c.district &&
        c.filingDeadline > core.date,
    );
    // Every pair of a body's seats up together, and whoever each party would
    // choose first for the second of them, where it would put someone up at
    // all and nobody of its side has filed. An officeholder: someone new is
    // made for the one seat, and can stand for no other.
    const pairs = statewide.flatMap((second) =>
      statewide
        .filter(
          (o) =>
            o.id !== second.id &&
            o.officeId === second.officeId &&
            o.electionDate === second.electionDate,
        )
        .slice(0, 1)
        .map((first) => ({ first, second })),
    );
    if (!pairs.length) {
      passedOver.push(
        `${where} (no statewide body with two seats up together)`,
      );
      continue;
    }
    let found: {
      first: ContestRow;
      second: ContestRow;
      pick: { party: string; side: number; personId: string };
    } | null = null;
    for (const { first, second } of pairs) {
      const right = contestRightShare(api, second);
      for (const party of partiesHere(api)) {
        if (
          found ||
          party.side === 0 ||
          !partyFieldsNominee(api, party.side, right) ||
          filingsInContest(api, second.id).some(
            (f) => partySide(f.party ?? null) === party.side,
          )
        )
          continue;
        const id = candidateChoices(api, second, party.name, 1)[0]?.id;
        if (id && core.people.has(id as PersonId))
          found = {
            first,
            second,
            pick: { party: party.name, side: party.side, personId: id },
          };
      }
    }
    if (!found) {
      passedOver.push(
        `${where} (no party's first choice for any of ${pairs.length} seats holds an office)`,
      );
      continue;
    }
    const { first, second, pick } = found;
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .put({
        id: `filing:${first.id}:${pick.personId}`,
        contestId: first.id,
        personId: pick.personId,
        filedOn: core.date,
        filedWith: "test",
        platform: [],
        party: pick.party,
        status: "on-ballot",
      } as never);
    fileStandingCandidates(api, second.id);
    const theirs = filingsInContest(api, second.id).filter(
      (f) => partySide(f.party ?? null) === pick.side,
    );
    expect(
      theirs.length,
      `${where}: ${pick.party} has nobody for ${second.id}`,
    ).toBe(1);
    expect(theirs[0]!.personId, where).not.toBe(pick.personId);
    process.stdout.write(
      `party's next choice: ${where}, ${second.title}; passed over ${passedOver.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place has a party choosing for a statewide body with two seats up together (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 400_000);
