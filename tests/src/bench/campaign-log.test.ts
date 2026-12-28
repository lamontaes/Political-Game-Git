// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { coreAPI } from "../../../src/core2/state";
import type { FilingRow } from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  type CauseRow,
} from "../../../src/core2/modules/campaigns";
import {
  campaignAct,
  campaignDay,
  campaignView,
} from "../../../src/bench/campaign";
import { endorsementsOf } from "../../../src/core2/modules/campaigns";
import { announceForOffice, localRaces } from "../../../src/bench/government";
import {
  buildBenchWorld,
  NoPlayerHereError,
  OPENING_WARMUP_DAYS,
} from "../../../src/bench/world";

// The campaign board's log (owner, Dec 1): each action, its date and what it did, read from the cause rows.
// Run now, file on the date (owner, Nov 17, after playing v0.113.0): "From
// day one the player can announce for a coming race, form a campaign
// committee, raise money and gather petition signatures. The official filing
// happens in the real window, and the year between is the campaign." A new
// life in a drawn place announces for its own race on day one, campaigns
// before the window, and files in the window with what it gathered.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;

type Race = {
  contestId: string;
  title: string;
  bar: string | null;
  mayAnnounce: boolean;
  announced: boolean;
  playerMayFile: boolean;
  filingOpens: string | null;
};

function opening() {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw++) {
    const place = drawPlace(
      draw === 0 ? seed : `${seed}:${draw}`,
      "campaign-log",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let core;
    try {
      ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        warmUpDays: OPENING_WARMUP_DAYS,
      }));
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${where}: no player can live here`);
      continue;
    }
    const races = (localRaces(core) as unknown as { races: Race[] }).races;
    const race = races.find((r) => r.mayAnnounce);
    if (race) return { core, race, where, passed };
    passed.push(
      `${where} on ${core.date}: no race to announce for (${races
        .map((r) => `${r.title}: ${r.bar ?? "open"}`)
        .join("; ")})`,
    );
  }
  throw new Error(
    `No drawn place had a race to announce for (seed ${seed}):\n${passed.join("\n")}`,
  );
}

describe("the campaign board's log", () => {
  it("lists each day's acts with the people they reached, from the cause rows", () => {
    const { core, race, where, passed } = opening();
    process.stdout.write(
      `campaign-log (GOLDEN_PATH_SEED=${seed}): ${where}, ${race.title}; passed over: ${passed.join(" | ") || "none"}\n`,
    );
    const api = coreAPI(core);
    const playerId = core.playerId!;
    const made = announceForOffice(core, playerId, race.contestId);
    expect(made.status, `${where}: ${JSON.stringify(made)}`).toBe("announced");
    const filingId = (made as { filing: FilingRow }).filing.id;
    const log = () =>
      (
        campaignView(core, playerId).campaigns.find(
          (c) => c.filing.id === filingId,
        ) as unknown as {
          done: {
            date: string;
            act: string;
            yes?: number;
            reached: number;
            warmer: number;
            cooler: number;
            no?: number;
            people: { personId: string; yes?: boolean }[];
          }[];
        }
      ).done;
    // Nothing done yet: nothing on the log.
    expect(log(), where).toEqual([]);

    const first = core.date;
    campaignDay(core, playerId, { filingId, kind: "canvass" });
    const rows = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .query("byCandidate", [playerId]) as unknown as CauseRow[]
    ).filter((r) => r.date === first);
    expect(rows.length, `${where}: the doors reached nobody`).toBeGreaterThan(
      0,
    );
    const afterOne = log();
    expect(afterOne.length, where).toBeGreaterThan(0);
    const doors = afterOne.find((e) => e.date === first && e.act === "door");
    expect(doors, `${where}: ${JSON.stringify(afterOne)}`).toBeTruthy();
    // The line is the record: the people the door rows name, each once.
    expect(doors!.reached, where).toBe(
      new Set(rows.filter((r) => r.act === "door").map((r) => r.voterId)).size,
    );

    // Each person met is named once with the answer they gave the player, and the two counts are
    // those answers. Someone who gave none is in neither.
    const answered = doors!.people.filter((p) => p.yes !== undefined);
    expect(
      doors!.people.map((p) => p.personId).sort(),
      `${where}: ${JSON.stringify(doors)}`,
    ).toEqual(
      [
        ...new Set(rows.filter((r) => r.act === "door").map((r) => r.voterId)),
      ].sort(),
    );
    expect(
      answered.length,
      `${where}: no door's answer was kept`,
    ).toBeGreaterThan(0);
    expect(doors!.yes, where).toBe(answered.filter((p) => p.yes).length);
    expect(doors!.no, where).toBe(answered.filter((p) => !p.yes).length);

    // An endorsement ask is a line too: who was asked and how many said yes, from the endorsement rows.
    campaignAct(core, playerId, { filingId, kind: "endorsement" }, 12 * 60);
    const asks = endorsementsOf(api, filingId).filter(
      (r) => r.askerId === playerId && r.date === first,
    );
    const afterAsk = log();
    const ask = afterAsk.find((e) => e.act === "endorsement-ask");
    if (asks.length)
      expect(ask, `${where}: ${JSON.stringify(log())}`).toMatchObject({
        date: first,
        reached: asks.length,
        yes: asks.filter((r) => r.answer === "yes").length,
      });

    // A later day's act is its own line, newest first.
    advanceCore(core, addDaysText(first, 1) as never);
    campaignDay(core, playerId, { filingId, kind: "canvass" });
    const afterTwo = log();
    expect(
      afterTwo[0]!.date > first,
      `${where}: ${JSON.stringify(afterTwo)}`,
    ).toBe(true);
    expect(
      afterTwo.filter((e) => e.date === first),
      where,
    ).toEqual(afterAsk.filter((e) => e.date === first));
  }, 900_000);
});
