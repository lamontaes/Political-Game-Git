import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import {
  ownResultFacts,
  wordOwnResult,
} from "../../../src/bench/archive-words";
import { ownRace } from "../../../src/bench/results";
import { atLargeGroup, contestOf } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { playTownRace } from "../../support/campaign-race-test-kit";

// The player's own loss in a race for several seats is told from the same
// reader as a win (E19, Dec 4: "{opponent} took the race for {office} from
// {name}." printed for losers at Lake Viking, Missouri and Blooming Grove,
// Indiana, three-seat races, because a loss kept only a name, an office and
// an opponent and so no line could tell that several seats were filled). The
// oracle is the count itself: the race's seats and the people it seated. The
// loss's facts name that count's seats and its winners, and the paper never
// says one rival took the race from the player. A place with no race for
// several seats and a loser the world keeps is passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`a loss in a race for several seats says so, and no one rival took the race (seed ${seed})`, () => {
  const passed: string[] = [];
  try {
    for (let draw = 0; draw < 8; draw += 1) {
      const place = drawPlace(`${seed}:loss:${draw}`, "own-loss-seats");
      const where = `${place.name} (${place.key}), seed ${seed}:loss:${draw}`;
      setBookkeeping(false);
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const played = playTownRace(core, where, 10);
      const seen = new Set<string>();
      let checked = 0;
      for (const printed of played.printed) {
        const id = String(printed.facts.sourceRecordId);
        if (!id.startsWith("election-result:") || seen.has(id)) continue;
        seen.add(id);
        const f = (core.durableLog.get(id as EntityId)?.facts ?? {}) as Record<
          string,
          string
        >;
        const seats = Number(f.seats ?? 1);
        if (seats < 2) continue;
        const totals = JSON.parse(f.totals ?? "{}") as Record<string, number>;
        // Who the count seated: each seat of the race has its own result
        // (a seat's totals name only those who filed for that seat).
        const api = coreAPI(core);
        const contest = contestOf(api, id.slice("election-result:".length));
        if (!contest) continue;
        const seated = atLargeGroup(api, contest).flatMap((seat) => {
          const won = (
            core.durableLog.get(`election-result:${seat.id}` as EntityId)
              ?.facts as Record<string, string> | undefined
          )?.winnerId;
          return won ? [won] : [];
        });
        const missed = Object.keys(totals).filter(
          (pid) => !seated.includes(pid) && core.people.has(pid as EntityId),
        );
        const winner = seated.find((pid) => core.people.has(pid as EntityId));
        for (const pid of missed) {
          const mine = ownRace(core, pid);
          if (!mine || mine.won) continue;
          const own = ownResultFacts(core, mine, pid);
          expect(
            own,
            `${where}: ${mine.recordId} facts for ${pid}`,
          ).not.toBeNull();
          const said = `${where}: ${mine.recordId} told as ${pid}'s loss`;
          const facts = own!.facts;
          // The loss says a race for several seats was filled, and who took
          // them: the same facts, from the same reader, as a seated winner's.
          expect(facts.atLarge?.text, `${said} (several seats)`).toBe("yes");
          expect(facts.seats?.text, `${said} (seat count)`).toBeTruthy();
          expect(facts.lost?.text, `${said} (still a loss)`).toBe("yes");
          expect(facts.won, `${said} (never a win)`).toBeUndefined();
          const winners = facts.winners?.text ?? "";
          const loser = core.people.get(pid as EntityId)!;
          expect(
            winners,
            `${said} (the loser is not among the winners)`,
          ).not.toContain(`${loser.givenName} ${loser.familyName}`);
          // The story may name only the first few of the winners, but it
          // never names anyone the count did not seat.
          for (const otherId of missed) {
            const other = core.people.get(otherId as EntityId);
            if (other)
              expect(
                winners,
                `${said} (${other.givenName} ${other.familyName} was not seated)`,
              ).not.toContain(`${other.givenName} ${other.familyName}`);
          }
          expect(winners, `${said} (some winner is named)`).toBeTruthy();
          if (winner) {
            const mate = ownRace(core, winner);
            const theirs = mate?.won
              ? ownResultFacts(core, mate, winner)
              : null;
            if (theirs)
              expect(
                [facts.atLarge?.text, facts.seats?.text, facts.winners?.text],
                `${said} (same reader as a winner's)`,
              ).toEqual([
                theirs.told?.facts.atLarge?.text,
                theirs.told?.facts.seats?.text,
                theirs.told?.facts.winners?.text,
              ]);
          }
          // Whatever the paper prints, no one rival took the race.
          const story = wordOwnResult(core, mine, pid);
          const text = [
            story?.headline,
            story?.lede,
            ...(story?.paragraphs ?? []),
          ]
            .filter(Boolean)
            .join(" | ");
          expect(text, `${said}: ${text}`).not.toMatch(/took the race for/i);
          checked += 1;
          process.stdout.write(
            `OWN LOSS ${said}: ${story ? text : "(no story told)"}\n`,
          );
        }
      }
      if (checked) {
        if (passed.length)
          process.stdout.write(`passed over: ${passed.join("; ")}\n`);
        return;
      }
      passed.push(
        `${where}: no race for several seats with a loser the world keeps`,
      );
    }
    expect.fail(
      `no loss in a race for several seats in 8 draws: ${passed.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
