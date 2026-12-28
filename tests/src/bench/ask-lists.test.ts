// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { coreAPI } from "../../../src/core2/state";
import {
  ELECTIONS_MODULE_ID,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  campaignFor,
  reachablePeople,
} from "../../../src/core2/modules/campaigns";
import { newsroomHere } from "../../../src/core2/modules/press";
import {
  announceCandidacy,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { campaignAct } from "../../../src/bench/campaign";
import { announceForOffice, localRaces } from "../../../src/bench/government";
import {
  buildBenchWorld,
  NoPlayerHereError,
  OPENING_WARMUP_DAYS,
} from "../../../src/bench/world";

// The ask lists (owner, Dec 1): no reporter and no declared rival on them, and the list closes when the race ends.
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
    const place = drawPlace(draw === 0 ? seed : `${seed}:${draw}`, "ask-lists");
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

describe("the ask lists", () => {
  it("leave out the newsroom and the announced rivals, and close with the race", () => {
    const { core, race, where, passed } = opening();
    process.stdout.write(
      `ask-lists (GOLDEN_PATH_SEED=${seed}): ${where}, ${race.title}; passed over: ${passed.join(" | ") || "none"}\n`,
    );
    const api = coreAPI(core);
    const playerId = core.playerId!;
    const made = announceForOffice(core, playerId, race.contestId);
    expect(made.status, `${where}: ${JSON.stringify(made)}`).toBe("announced");
    const filingId = (made as { filing: FilingRow }).filing.id;
    const campaign = () => campaignFor(api, filingId);
    const player = core.people.get(playerId)!;

    // A declared rival: someone else announces for the same race. They are in
    // the player's circle (the case the list must still leave out).
    const neighbors = [...core.people.values()].filter(
      (p) => p.alive && p.id !== playerId && p.tier !== "husk",
    );
    let rivalId: string | null = null;
    for (const candidate of neighbors) {
      const rival = announceCandidacy(api, {
        personId: candidate.id,
        contestId: race.contestId,
        platform: [],
      });
      if (rival.status === "announced") {
        rivalId = candidate.id;
        break;
      }
    }
    expect(rivalId, `${where}: no one else could announce`).not.toBeNull();
    const newsroom = [...newsroomHere(api)].filter(
      (id) => id !== playerId && id !== rivalId,
    );
    const knows = new Set([rivalId!, ...newsroom]);
    for (const id of knows) player.knownIds.add(id);
    process.stdout.write(
      `ask-lists: ${newsroom.length} in the newsroom, rival ${rivalId}\n`,
    );
    const list = reachablePeople(api, campaign());
    expect(
      list.includes(rivalId!),
      `${where}: a declared rival is on the list`,
    ).toBe(false);
    for (const id of newsroom)
      expect(list.includes(id), `${where}: ${id} writes the news`).toBe(false);
    expect(list.length, `${where}: the list is empty`).toBeGreaterThan(0);

    // The endorsement ask the player makes reads the same list.
    const endorsed = (
      campaignAct(
        core,
        playerId,
        { filingId, kind: "endorsement" },
        12 * 60,
      ) as {
        answers: { personId: string }[];
      }
    ).answers.map((a) => a.personId);
    expect(endorsed.length, `${where}: nobody was asked`).toBeGreaterThan(0);
    expect(endorsed.includes(rivalId!), `${where}: a rival was asked`).toBe(
      false,
    );
    for (const id of newsroom)
      expect(endorsed.includes(id), `${where}: ${id} was asked`).toBe(false);

    // The race ends: election day passes and the list is closed.
    const contest = api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .get(race.contestId) as unknown as ContestRow;
    advanceCore(core, addDaysText(contest.electionDate, 1) as never);
    expect(reachablePeople(api, campaign()), where).toEqual([]);
  }, 1_800_000);
});
