import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { electionDay, electionNight } from "../../../src/bench/election-night";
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
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  ballotOf,
  candidateIdentity,
  rankTotals,
  resultOf,
  VOTING_MODULE_ID,
} from "../../../src/core2/modules/voting";
import { ownRace } from "../../../src/bench/results";
import { homeOf } from "../../../src/bench/scene";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { gatherSignatures } from "../../support/campaign-petition-kit";
import { advanceToRaceFiling } from "../../support/gov-test-clock";

// Election morning tells a candidate "against" one name only when one name is
// the other side (E12, Dec 4: Whitehall's panel said "You're on the ballot for
// Council member, against Neil Giles" with nine names on the ballot). The test
// draws places by waiting for a council that fills several seats, files more
// residents than seats, runs to the eve of the election, and reads the
// narrator's morning lines for a filer. No line may name another candidate,
// since no one of them is the rival. It names every place it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 10;

it(`a race for several seats names no one rival on election morning and marks every winner that night (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `election-day-many-names:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const race = allContests(api)
      .filter(
        (c: ContestRow) =>
          !c.special && c.filingOpens && atLargeGroup(api, c).length > 1,
      )
      .sort((a, b) => a.filingOpens!.localeCompare(b.filingOpens!))[0];
    if (!race) {
      passedOver.push(`${where} (no race for several seats)`);
      continue;
    }
    const seats = [...atLargeGroup(api, race)];
    advanceToRaceFiling(core, race);
    const town = core.people.get(core.playerId!)?.placeId;
    const residents = [...core.people.values()]
      .filter(
        (p) =>
          p.alive &&
          p.placeId === town &&
          !checkEligibility(api, p.id, seats[0]!.id, null).some((c) => !c.met),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const filers: PersonId[] = [];
    const filingIds: string[] = [];
    for (const person of residents) {
      if (filers.length > seats.length + 1) break;
      const result = fileCandidacy(api, {
        personId: person.id,
        contestId: seats[filers.length % seats.length]!.id,
        platform: [],
      });
      if (["petitioning", "on-ballot"].includes(result.status ?? "")) {
        filers.push(person.id);
        filingIds.push(result.filing.id);
      }
    }
    if (filers.length < 3) {
      passedOver.push(`${where} (the clerk took ${filers.length} filings)`);
      continue;
    }
    gatherSignatures(core, ...filingIds);
    const day = makeIsoDate(seats[0]!.electionDate);
    advanceCore(core, addDays(day, -1));
    const standing = new Set<string>();
    // The filer whose own seat's ballot holds another name: the case the
    // engine once answered with "against" that one name.
    let me: string | undefined;
    for (const seat of seats) {
      const onBallot = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("filings")
          .query("byContest", [seat.id]) as unknown as {
          personId: string;
          status: string;
        }[]
      )
        .filter((row) => row.status === "on-ballot")
        .map((row) => row.personId);
      for (const id of onBallot) standing.add(id);
      if (!me && onBallot.length > 1) me = onBallot[0];
    }
    if (standing.size < 3 || standing.size <= seats.length || !me) {
      passedOver.push(
        `${where} (${standing.size} names on the ballot for ${seats.length} seats, or none sharing a seat's ballot)`,
      );
      continue;
    }
    const morning = electionDay(core, me, null, true, day);
    const names = [...standing]
      .filter((id) => id !== me)
      .map((id) => candidateIdentity(api, id))
      .map((who) => `${who?.givenName} ${who?.familyName}`);
    expect(
      morning.lines.length,
      `${where}: the morning has a ballot line`,
    ).toBeGreaterThan(0);
    for (const line of morning.lines)
      for (const name of names)
        expect(
          line.text.includes(name),
          `${where}: "${line.text}" names one of ${standing.size - 1} other candidates`,
        ).toBe(false);
    // That night the board marks every winner, and no line names one of them as the winner.
    advanceCore(core, addDays(day, 1));
    const won = seats.map((seat) => resultOf(api, seat.id)?.winnerId);
    const winners = won.map((id) => {
      const who = candidateIdentity(api, id!);
      return `${who?.givenName} ${who?.familyName}`;
    });
    const night = electionNight(core, me)!;
    const last = night.steps.at(-1)!;
    expect(
      last.totals
        // A seat whose recount is still open has someone ahead, not a winner.
        .filter((row) => row.won || row.ahead)
        .map((row) => night.people[row.id]!.name)
        .sort(),
      `${where}: the board marks everyone the count seated`,
    ).toEqual([...winners].sort());
    for (const line of last.lines) {
      const named = winners.filter((name) => line.text.includes(name));
      expect(
        [0, winners.length],
        `${where}: "${line.text}" names ${named.length} of ${winners.length} winners`,
      ).toContain(named.length);
    }
    // Someone who only voted watches at home, with whoever they live with.
    const voter = residents.find(
      (p) =>
        !standing.has(p.id) &&
        !filers.includes(p.id) &&
        (core.households.get(p.householdId)?.memberIds.length ?? 0) > 1 &&
        ballotOf(api, seats[0]!.id, p.id)?.voted,
    );
    expect(voter, `${where}: no neighbor voted`).toBeDefined();
    const watched = electionNight(core, voter!.id)!.scene!;
    expect(watched.place, `${where}: where a voter watches`).toBe(
      homeOf(core, voter!.id, 20 * 60),
    );
    const family = core.households.get(voter!.householdId)!.memberIds;
    expect(watched.people.length, where).toBeGreaterThan(0);
    for (const row of watched.people)
      expect(family, `${where}: ${row.personId} isn't home`).toContain(
        row.personId,
      );
    // A tie for the last seat that a second election still has to settle: the kept count is set
    // level here, since a drawn town seldom ties (election-ties.test.ts plays the engine's own).
    // The board marks both names, and neither is told as beaten.
    const ranked = rankTotals(resultOf(api, seats[0]!.id)!.totals);
    const cut = [ranked[seats.length - 1]![0], ranked[seats.length]![0]];
    const results = api.moduleState(VOTING_MODULE_ID).table("results");
    for (const seat of seats) {
      const kept = resultOf(api, seat.id)!;
      const open = cut.includes(kept.winnerCandidateId ?? "");
      results.put({
        ...kept,
        totals: { ...kept.totals, [cut[1]!]: kept.totals[cut[0]!]! },
        ...(open ? { winnerId: null, winnerCandidateId: null } : {}),
      } as unknown as Parameters<typeof results.put>[0]);
    }
    for (const id of cut) {
      const board = electionNight(core, id!)!.steps.at(-1)!;
      expect(
        board.totals.filter((row) => row.tied).map((row) => row.id),
        `${where}: the board marks both tied names`,
      ).toEqual(expect.arrayContaining(cut));
      expect(
        board.totals.some((row) => cut.includes(row.id) && row.won),
        `${where}: a tied name won`,
      ).toBe(false);
      expect(ownRace(core, id!), `${where}: a tie told as a loss`).toBeNull();
    }
    process.stdout.write(
      `election-night: ${where}; ${last.totals.map((row) => `${night.people[row.id]!.name} ${row.votes}${row.won ? " won" : ""}`).join(", ")}; lines "${last.lines.map((l) => l.text).join(" / ")}"\n`,
    );
    process.stdout.write(
      `election-day-many-names: ${where}; ${standing.size} names on the ballot, lines "${morning.lines.map((l) => l.text).join(" / ")}"; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place gave a race for several seats with three names (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 900_000);
