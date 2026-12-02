import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { wordOwnResult } from "../../../src/bench/archive-words";
import { ownRace } from "../../../src/bench/results";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { playTownRace } from "../../support/campaign-race-test-kit";

// The paper tells the player's own win as it tells the same count: the votes
// to the runner-up, and for a race that fills several seats who took them.
// Before, the player's own result carried only their name, the office and an
// opponent, so none of the news bank's count pieces could play and a win by
// one vote read like a landslide (Story Night's road read, Dec 2).
// A town race is played in a drawn place by the race kit, then each person it
// counted as a winner is told as the player's own result.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

const wordsOf = (row: {
  headline?: string;
  lede?: string;
  paragraphs?: string[];
}) => [row.headline, ...(row.paragraphs ?? [row.lede])].join(" | ");

it("the player's own win names the count and the other side, and the winners of a many-seat race", () => {
  const passed: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const place = drawPlace(`${seed}:agree:${draw}`, "concession-reported");
    const where = `${place.name} (${place.key}), seed ${seed}:agree:${draw}`;
    setBookkeeping(false);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const played = playTownRace(core, where, 10);
    // Each race the paper printed with a runner-up named (a contested count).
    const told: string[] = [];
    const toldIds = new Set<string>();
    for (const printed of played.printed) {
      const id = String(printed.facts.sourceRecordId);
      if (!id.startsWith("election-result:") || toldIds.has(id)) continue;
      toldIds.add(id);
      const record = core.durableLog.get(id as EntityId);
      const f = (record?.facts ?? {}) as Record<string, string>;
      const winner = f.winnerId;
      if (!winner || !core.people.has(winner as EntityId)) continue;
      const race = ownRace(core, winner);
      if (!race || race.recordId !== id || !race.won) continue;
      const totals = JSON.parse(f.totals ?? "{}") as Record<string, number>;
      const field = Object.keys(totals).length;
      const seats = Number(f.seats ?? 1);
      // Nobody ran against them: no count to name, but a win never reads as
      // a loss ("came up short in the race", Wallace, South Dakota).
      const unopposed = field <= seats;
      // Every person the count seated is told their own result: the story
      // names them, the other side, and for a race with several seats who
      // else took a seat.
      const seated = Object.entries(totals)
        .filter(([pid]) => core.people.has(pid as EntityId))
        .sort((a, b) => b[1] - a[1])
        .slice(0, seats)
        .map(([pid]) => pid);
      for (const pid of seated) {
        const mine = ownRace(core, pid);
        if (!mine || !mine.won) continue;
        const own = wordOwnResult(core, mine, pid);
        expect(
          own,
          `${where}: ${mine.recordId} worded for ${pid}`,
        ).not.toBeNull();
        const text = wordsOf(own!);
        const family = core.people.get(pid as EntityId)!.familyName;
        const said = `${where}: ${mine.recordId} told as ${family}'s: ${text}`;
        expect(text, said).toContain(family);
        // No sentence tells this winner's race as a loss. A story may say
        // another candidate "came in third" or "lost the race to" the winner,
        // so each sentence is read on its own: it passes only when a candidate
        // the count did not seat is named before the winner is (Wellesley,
        // Massachusetts: "Sampson came in third"). A sentence naming nobody
        // fails too.
        const losers = Object.keys(totals)
          .filter((other) => !seated.includes(other))
          .map((other) => core.people.get(other as EntityId)?.familyName)
          .filter((name): name is string => Boolean(name));
        const toldAsLoss = text
          .split(/(?<=[.!?])\s+|\s\|\s/)
          .filter((sentence) =>
            /came up short|lost the race|came in (?:second|third)/i.test(
              sentence,
            ),
          )
          .filter((sentence) => {
            const at = (name: string) => sentence.indexOf(name);
            const first = losers
              .map(at)
              .filter((i) => i >= 0)
              .sort((x, y) => x - y)[0];
            const mineAt = at(family);
            return first === undefined || (mineAt >= 0 && mineAt < first);
          });
        expect(toldAsLoss, `${said} (a winner never came up short)`).toEqual(
          [],
        );
        if (unopposed) {
          expect(text, `${said} (no one ran against them)`).toMatch(
            /no opponents?|no opposition|only names?|no one ran|nobody ran/i,
          );
          continue;
        }
        const rival = mine.rival!;
        if (seats === 1) {
          const fmt = (n: number) => n.toLocaleString("en-US");
          expect(text, `${said} (count)`).toMatch(
            new RegExp(`\\b${fmt(mine.votes)}\\b`),
          );
          expect(text, `${said} (other side)`).toContain(
            rival.name.split(" ").at(-1)!,
          );
        } else {
          const others = seated
            .filter((other) => other !== pid)
            .map((other) => core.people.get(other as EntityId)!.familyName);
          expect(
            others.some((name) => text.includes(name)),
            `${said} (who else won: ${others.join(", ")})`,
          ).toBe(true);
        }
        told.push(`${mine.recordId} (${family}): ${text}`);
      }
    }
    if (told.length) {
      process.stdout.write(`OWN WIN ${where}\n  ${told.join("\n  ")}\n`);
      if (passed.length)
        process.stdout.write(`passed over: ${passed.join("; ")}\n`);
      return;
    }
    passed.push(`${where}: no contested race a winner is told from`);
  }
  expect.fail(`no contested race in 8 draws: ${passed.join("; ")}`);
}, 900000);
