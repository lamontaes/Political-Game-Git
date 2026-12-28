/**
 * A primary for several seats gives each voter a vote for each, as its ballot
 * says ("vote for up to two"). A resident who said yes at the door to two of a
 * party's candidates keeps both promises: the second yes gains its candidate
 * votes and takes none from the first. With one vote a voter, the two yeses
 * stood level and the ballot came back blank.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { CAMPAIGNS_MODULE_ID } from "../../../src/core2/modules/campaigns";
import {
  atLargeGroup,
  ballot,
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { countedVoters, holdPrimary } from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** States whose legislative districts elect two or more members together (SG-GOV-seat-designation-block). */
const PAIRS = ["AZ", "MD", "ND", "NH", "NJ", "SD"].map((s) => `US-${s}`);
/** Places opened before giving up. */
const DRAWS = 6;
/** The spring of an election year, with the primaries ahead. */
const START = "2026-04-20";

it("a second yes in a primary for several seats never costs the first candidate votes", () => {
  const was = setBookkeeping(false);
  const passedOver: string[] = [];
  let opened = 0;
  try {
    for (let draw = 0; opened < DRAWS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "primary-several-seats");
      if (!PAIRS.includes(place.state)) continue;
      opened += 1;
      const where = `${place.name} (${place.key}), run seed ${seed}:${draw}`;
      const { core } = buildBenchWorld(place.seed, START, {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const race = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .rows() as unknown as ContestRow[]
      )
        .filter((c) => c.primaryDate && c.primaryDate > core.date)
        .sort(
          (a, b) =>
            a.primaryDate!.localeCompare(b.primaryDate!) ||
            a.id.localeCompare(b.id),
        )
        .map((c) => atLargeGroup(api, c))
        .find((group) => group.length > 1);
      if (!race) {
        passedOver.push(`${where}: no primary for several seats`);
        continue;
      }
      advanceCore(core, addDays(makeIsoDate(race[0]!.primaryDate!), -1));
      const byParty = new Map<string, FilingRow[]>();
      for (const f of race.flatMap((c) => ballot(api, c.id)))
        if (f.party && f.personId !== core.playerId)
          byParty.set(f.party, [...(byParty.get(f.party) ?? []), f]);
      const field = [...byParty.values()].find((f) => f.length > 1);
      if (!field) {
        passedOver.push(`${where}: no party with two names on its ballot`);
        continue;
      }
      const first = field[0]!;
      // Nobody standing gives a yes here: a candidate votes for themselves
      // first, so two yeses beside that are one more than a two-seat ballot holds.
      const standing = new Set(field.map((f) => f.personId));
      const residents = [
        ...[...api.state.people.values()]
          .filter(
            (p) => p.alive && p.id !== core.playerId && !standing.has(p.id),
          )
          .map((p) => p.id as string),
        ...countedVoters(api).map((v) => v.id as string),
      ];
      const pledges = api.moduleState(CAMPAIGNS_MODULE_ID).table("pledges");
      for (const row of pledges.rows()) pledges.remove(row.id);
      const sayYes = (f: FilingRow) => {
        for (const voterId of residents.filter((id) => !standing.has(id)))
          pledges.put({
            id: `${voterId}|${f.contestId}|${f.personId}`,
            voterId,
            candidateId: f.personId,
            contestId: f.contestId,
            date: core.date,
            canvasserId: f.personId,
            causeId: null,
            firmness: 1,
          });
      };
      const count = () => {
        // The count only marks who lost and says so; the filings go back as they were.
        const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
        const kept = filings.rows().map((row) => ({ ...row }));
        // Someone nobody voted for isn't in the count's tally.
        const votes = {
          ...Object.fromEntries(
            race.flatMap((c) => ballot(api, c.id)).map((f) => [f.personId, 0]),
          ),
          ...holdPrimary(api, race[0]!.id).votes,
        };
        for (const row of kept) filings.put(row);
        return votes;
      };
      // One more name than there are seats never lowers the turnout: with a
      // seat for everyone there is nothing to decide, and with one name more
      // there is. Every ballot marks as many either way, so the votes count
      // the voters.
      const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
      const names: FilingRow[] = [...field];
      while (names.length <= race.length) {
        const taken = new Set(names.map((f) => f.personId));
        const personId = residents.find(
          (id) => api.state.people.has(id as PersonId) && !taken.has(id),
        );
        if (!personId) break;
        names.push({
          ...first,
          id: `filing:${first.contestId}:${personId}`,
          personId,
        });
      }
      expect(names.length, where).toBeGreaterThan(race.length);
      for (const f of names) standing.add(f.personId);
      const turnout = (on: readonly FilingRow[]) => {
        for (const f of names) filings.remove(f.id);
        for (const f of on) filings.put({ ...f } as never);
        const votes = count();
        return on.reduce((n, f) => n + (votes[f.personId] ?? 0), 0);
      };
      const everyoneWins = turnout(names.slice(0, race.length));
      const oneLoses = turnout(names.slice(0, race.length + 1));
      process.stdout.write(
        `PRIMARY TURNOUT ${where}: ${race.length} names for ${race.length} seats ${everyoneWins} votes, one more name ${oneLoses}\n`,
      );
      // Each candidate's votes are rounded to whole ones, by a half at most, so
      // where a handful vote the two totals can differ by the rounding alone.
      const rounding = (race.length + race.length + 1) / 2;
      expect(
        oneLoses,
        `${where}: votes once one more person stands`,
      ).toBeGreaterThanOrEqual(everyoneWins - rounding);

      // Now someone will lose. The residents say yes to everyone but the
      // second candidate, then to the first alone, then to the first and the
      // second: a town may be a handful of a district's voters, and they may
      // like the second already, so the second's votes are read against
      // ballots their neighbors' yeses had filled.
      const second = names[1]!;
      const forget = () => {
        for (const row of pledges.rows()) pledges.remove(row.id);
      };
      for (const f of names) if (f !== second) sayYes(f);
      const others = count();
      forget();
      sayYes(first);
      const one = count();
      sayYes(second);
      const both = count();
      process.stdout.write(
        `PRIMARY ${where}: ${race.length} seats, ${race.length + 1} of ${first.party}; yes to the first ${one[first.personId]} and ${one[second.personId]}, to all but the second ${others[second.personId]}, to both ${both[first.personId]} and ${both[second.personId]}\n`,
      );
      expect(
        both[first.personId]!,
        `${where}: the first candidate's votes once residents say yes to a second`,
      ).toBeGreaterThanOrEqual(one[first.personId]!);
      expect(
        both[second.personId]!,
        `${where}: the second candidate's votes`,
      ).toBeGreaterThan(others[second.personId]!);
      return;
    }
  } finally {
    setBookkeeping(was);
  }
  throw new Error(
    `seed ${seed}: no drawn place held one: ${passedOver.join("; ")}`,
  );
}, 600_000);
